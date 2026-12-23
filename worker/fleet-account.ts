import { z } from "zod";
import { CAPABILITY, workspaceInput } from "../shared/domain";
import { SOURCE_LIMITS } from "../shared/sources";
import {
  accountPauseInput,
  accountScanInput,
  discoveredRepositorySchema,
  FLEET_DISCOVERY_LIMITS as LIMITS,
  type AccountMode,
  type AccountScan,
  type AccountStatus,
  type DiscoveredRepository,
  type FleetProviderRecord,
} from "../shared/fleet-discovery";
import { credentialHash } from "./credential-hash";
import { DomainError } from "./errors";
import {
  authorizeFleet,
  FleetAuthority,
  fleetActorGuard,
  readFleetProvider,
} from "./fleet-authority";
import { compareFleetRecords } from "./fleet-comparison";
import { fleetInventory } from "./fleet-discovery";
import { collectFleetDiscovery } from "./fleet-discovery-client";
import type { WorkspaceService } from "./service";

const MAX = SOURCE_LIMITS.REPOSITORIES;
const catalog = z
  .object({
    observedAt: z.iso.datetime(),
    retryAt: z.iso.datetime().nullable(),
    issue: z.enum(["capacity", "incomplete", "access"]).nullable(),
    records: z
      .array(discoveredRepositorySchema.extend({ fork: z.boolean() }))
      .max(MAX),
  })
  .strict();
export type AccountCatalog = z.infer<typeof catalog>;
export type AccountPolicy = {
  revision: number;
  owner: string;
  mode: AccountMode;
  baseline_json: string;
  subject: string;
  token_id: string | null;
  member_revision: number;
  source_revision: number;
  credential_hash: string;
};

async function collectAccount(
  authority: FleetAuthority,
  owner: string,
  token: string,
) {
  const { context, sourceId, source } = authority;
  const signal = AbortSignal.timeout(LIMITS.REQUEST_TIMEOUT_MS);
  const observedAt = new Date(context.now()).toISOString();
  const fail = (
    issue: NonNullable<AccountCatalog["issue"]>,
    retryAt: string | null = null,
  ) => ({ observedAt, retryAt, issue, records: [] });
  const grant = authority.discoveryAuthority?.repositories.filter(
    (row) => row.fullName.split("/")[0].toLowerCase() === owner,
  );
  if (grant && !grant.length) return fail("access");
  const records: AccountCatalog["records"] = [];
  let total = grant?.length;
  let after: string | null = null;
  const cursors = new Set<string>();
  const names = new Set<string>();
  const ids = new Set<string>();
  for (let start = 0; start < MAX; start += LIMITS.PAGE_SIZE) {
    if (start) await authority.assertLive();
    const lookups =
      grant?.slice(start, start + LIMITS.PAGE_SIZE).map((row) => ({
        repositoryId: String(row.id),
        fullName: row.fullName,
        githubId: null,
      })) ?? [];
    const page = authority.restrictProviderResult(
      await collectFleetDiscovery(
        grant
          ? { kind: "enrolled", cursor: null }
          : {
              kind: "owner",
              owner,
              cursor: after
                ? { owner, after, sourceId, sourceRevision: source.revision }
                : null,
            },
        lookups,
        token,
        { now: context.now, signal },
      ),
    );
    if (page.read.state !== "observed" || page.retryAt)
      return fail("incomplete", page.retryAt);
    total ??= page.total ?? undefined;
    if (total === undefined || (!grant && page.total !== total))
      return fail("incomplete");
    if (total > MAX) return fail("capacity");
    for (const record of page.records) {
      const row = record.repository;
      if (!row || row.fork === undefined || record.read.state !== "observed")
        return fail("incomplete");
      const name = row.fullName.toLowerCase();
      if (
        ids.has(row.githubId) ||
        names.has(name) ||
        (grant && record.lookupFullName?.toLowerCase() !== name)
      )
        return fail("incomplete");
      ids.add(row.githubId);
      names.add(name);
      records.push({ ...row, fork: row.fork, description: "" });
    }
    if (grant ? records.length === total : !page.hasMore) {
      if (records.length !== total) return fail("incomplete");
      records.sort((a, b) => a.fullName.localeCompare(b.fullName, "en"));
      return { observedAt, retryAt: null, issue: null, records };
    }
    if (!grant) {
      after = page.nextCursor;
      if (!after || cursors.has(after)) return fail("incomplete");
      cursors.add(after);
    }
  }
  return fail("incomplete");
}

export async function readAccount(
  authority: FleetAuthority,
  owner: string,
  validate?: () => Promise<void>,
) {
  const { context, workspaceId, sourceId } = authority;
  const result = await readFleetProvider(
    authority,
    { kind: "account", owner },
    catalog,
    (token) => collectAccount(authority, owner, token),
    validate,
  );
  const evidence = result.evidence;
  if (!evidence || result.state !== "ready")
    throw new DomainError(
      "provider_waiting",
      result.nextReadAt
        ? `GitHub discovery is busy. Retry after ${result.nextReadAt}.`
        : "Choose an enabled source or an empty source with GitHub collection access.",
      409,
    );
  if (evidence.issue === "capacity")
    throw new DomainError(
      "capacity",
      `This account exceeds ${MAX} repositories. Use a smaller App grant or enroll by page. No partial catalog was accepted.`,
      422,
    );
  if (evidence.issue)
    throw new DomainError(
      "provider_unavailable",
      `HQ could not verify the entire account. Check the owner and repository access, then retry after ${result.nextReadAt ?? "the provider cooldown"}.`,
      422,
    );
  const scanId = await credentialHash(
    JSON.stringify([
      workspaceId,
      sourceId,
      authority.source.revision,
      authority.credential?.hash,
      owner,
      evidence.records,
    ]),
  );
  const policy = await context.db
    .prepare(
      "SELECT * FROM github_account_sync WHERE workspace_id=? AND source_id=?",
    )
    .bind(workspaceId, sourceId)
    .first<AccountPolicy>();
  await authority.assertLive();
  return {
    scanId,
    policy,
    records: evidence.records,
    observedAt: evidence.observedAt,
  };
}

export function accountRecords(
  records: DiscoveredRepository[],
): FleetProviderRecord[] {
  return records.map((repository) => ({
    repository,
    repositoryId: null,
    lookupFullName: null,
    lookupGithubId: repository.githubId,
    read: { state: "observed", reason: "complete" },
  }));
}
export function missingFromAccount(
  baseline: DiscoveredRepository[],
  records: DiscoveredRepository[],
) {
  const visible = new Set(records.map((row) => row.githubId));
  return baseline.filter((row) => !visible.has(row.githubId));
}
export async function scanAccount(
  context: WorkspaceService,
  input: unknown,
): Promise<AccountScan> {
  const { workspaceId, sourceId, sourceRevision, owner } =
    accountScanInput.parse(input);
  const authority = await FleetAuthority.open(
    context,
    workspaceId,
    sourceId,
    sourceRevision,
    true,
  );
  const { scanId, observedAt, records, policy } = await readAccount(
    authority,
    owner,
  );
  const candidates = compareFleetRecords(
    accountRecords(records),
    await fleetInventory(authority),
  );
  const sameOwner =
    policy?.owner === owner &&
    policy.credential_hash === authority.credential?.hash;
  return {
    owner,
    scanId,
    observedAt,
    candidates,
    policyRevision: policy?.revision ?? 0,
    mode: sameOwner ? policy.mode : "review",
    previousOwner: policy?.owner ?? null,
    grantLimited: !!authority.discoveryAuthority,
    absent: sameOwner
      ? missingFromAccount(JSON.parse(policy.baseline_json), records).map(
          (row) => row.fullName,
        )
      : [],
  };
}

export async function pauseAccount(context: WorkspaceService, input: unknown) {
  const { workspaceId, sourceId, policyRevision } =
    accountPauseInput.parse(input);
  const revision = await authorizeFleet(context, workspaceId, CAPABILITY.ADMIN);
  await authorizeFleet(context, workspaceId, CAPABILITY.EDIT);
  const admin = fleetActorGuard(
    context,
    workspaceId,
    CAPABILITY.ADMIN,
    revision,
  );
  const edit = fleetActorGuard(context, workspaceId, CAPABILITY.EDIT, revision);
  const row = await context.db
    .prepare(
      `UPDATE github_account_sync SET next_scan_at=NULL, mode='manual',revision=revision+1
    WHERE workspace_id=? AND source_id=? AND revision=? AND mode<>'manual' AND ${admin.sql} AND ${edit.sql}
    RETURNING source_id AS sourceId, revision AS policyRevision, mode`,
    )
    .bind(
      workspaceId,
      sourceId,
      policyRevision,
      ...admin.values,
      ...edit.values,
    )
    .first();
  if (!row)
    throw new DomainError(
      "revision_conflict",
      "The account check settings changed. Reload Overview and check the saved mode.",
      409,
    );
  return row;
}

export async function accountStatus(
  context: WorkspaceService,
  input: unknown,
): Promise<AccountStatus[]> {
  const { workspaceId } = workspaceInput.parse(input);
  const revision = await authorizeFleet(context, workspaceId, CAPABILITY.ADMIN);
  const actor = fleetActorGuard(
    context,
    workspaceId,
    CAPABILITY.ADMIN,
    revision,
  );
  const rows = await context.db
    .prepare(
      `SELECT a.source_id AS sourceId,a.revision AS policyRevision,a.owner,a.mode,a.checked_at AS checkedAt,
    CASE WHEN s.revision<>a.source_revision OR m.revision<>a.member_revision THEN 'revision_conflict' ELSE a.issue END AS issue,
    count(CASE WHEN json_extract(item.value,'$.archived')=0 THEN 1 END) AS active,
    count(CASE WHEN json_extract(item.value,'$.archived')=0 THEN r.id END) AS enrolled,
    count(CASE WHEN json_extract(item.value,'$.archived')=0 AND s.enabled=1 AND r.lifecycle='active' THEN sr.repository_id END) AS monitored,
    count(CASE WHEN r.id IS NOT NULL AND ((r.lifecycle='archived')<>json_extract(item.value,'$.archived') OR r.full_name COLLATE BINARY<>json_extract(item.value,'$.fullName'))
      OR (r.id IS NULL AND json_extract(item.value,'$.archived')=1) THEN 1 END) AS changed,
    (SELECT count(*) FROM json_each(a.baseline_json) b WHERE NOT EXISTS (SELECT 1 FROM json_each(a.records_json) v WHERE json_extract(b.value,'$.githubId')=json_extract(v.value,'$.githubId'))) AS absent
    FROM github_account_sync a JOIN connections s ON s.workspace_id=a.workspace_id AND s.id=a.source_id
    JOIN members m ON m.workspace_id=a.workspace_id AND m.subject=a.subject
    LEFT JOIN json_each(a.records_json) item
    LEFT JOIN repositories named ON named.workspace_id=a.workspace_id AND named.full_name=json_extract(item.value,'$.fullName')
    LEFT JOIN repositories r ON r.workspace_id=a.workspace_id AND r.id=COALESCE(
      (SELECT MIN(g.repository_id) FROM github_repository_identities g
        JOIN repositories current ON current.workspace_id=g.workspace_id AND current.id=g.repository_id AND current.full_name=g.full_name
        WHERE g.workspace_id=a.workspace_id AND g.github_id=json_extract(item.value,'$.githubId')
        HAVING MIN(g.repository_id)=MAX(g.repository_id)),named.id)
      AND (named.id IS NULL OR named.id=r.id)
      AND NOT EXISTS(SELECT 1 FROM github_repository_identities g WHERE g.workspace_id=r.workspace_id AND g.repository_id=r.id AND g.full_name=r.full_name AND g.github_id<>json_extract(item.value,'$.githubId'))
    LEFT JOIN source_repositories sr ON sr.workspace_id=a.workspace_id AND sr.source_id=a.source_id AND sr.repository_id=r.id
    WHERE a.workspace_id=? AND ${actor.sql} GROUP BY a.source_id ORDER BY a.owner LIMIT ?`,
    )
    .bind(workspaceId, ...actor.values, SOURCE_LIMITS.SOURCES)
    .all<AccountStatus>();
  await authorizeFleet(context, workspaceId, CAPABILITY.ADMIN);
  return rows.results;
}
