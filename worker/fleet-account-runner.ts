import { CAPABILITY } from "../shared/domain";
import {
  accountSelection,
  type DiscoveredRepository,
} from "../shared/fleet-discovery";
import { SOURCE_LIMITS } from "../shared/sources";
import { emitDiagnostic } from "./diagnostics";
import { DomainError } from "./errors";
import {
  accountRecords,
  missingFromAccount,
  readAccount,
  type AccountPolicy,
} from "./fleet-account";
import { authorizeFleet, FleetAuthority } from "./fleet-authority";
import { compareFleetRecords } from "./fleet-comparison";
import { fleetInventory } from "./fleet-discovery";
import { deliverWorkspacePush } from "./workspace-push";
import { WorkspaceService } from "./service";
import type { Env } from "./types";

const RETRY_MS = 15 * SOURCE_LIMITS.MINUTE_MS;
type Due = AccountPolicy & { workspace_id: string; source_id: string };
export async function runAccountSync(env: Env, now: () => number = Date.now) {
  const start = now();
  const correlationId = crypto.randomUUID();
  const db = env.HQ_DB;
  const retry = new Date(start + RETRY_MS).toISOString();
  const row = await db
    .prepare(
      `UPDATE github_account_sync SET next_scan_at=?
    WHERE rowid=(SELECT rowid FROM github_account_sync WHERE next_scan_at<=? AND mode<>'manual' ORDER BY next_scan_at LIMIT 1)
    RETURNING *`,
    )
    .bind(retry, new Date(start).toISOString())
    .first<Due>();
  if (!row) return;
  const {
    workspace_id: workspaceId,
    source_id: sourceId,
    source_revision: sourceRevision,
    owner,
    mode,
  } = row;
  const context = new WorkspaceService(
    env,
    {
      subject: row.subject,
      displayName: "GitHub account sync",
      workspaceId,
      tokenId: row.token_id ?? undefined,
    },
    false,
    now,
  );
  let code: string | null = null;
  let state: "checked" | "enrolled" | "failed" = "checked";
  try {
    const authority = await FleetAuthority.open(
      context,
      workspaceId,
      sourceId,
      sourceRevision,
      true,
    );
    const revision = await authorizeFleet(
      context,
      workspaceId,
      CAPABILITY.EDIT,
    );
    if (
      revision !== row.member_revision ||
      authority.memberRevision !== revision ||
      authority.credential?.hash !== row.credential_hash
    )
      throw new DomainError(
        "revision_conflict",
        "Review account permissions again.",
        409,
      );
    const validate = async () => {
      const current = await db
        .prepare(
          "SELECT 1 FROM github_account_sync WHERE workspace_id=? AND source_id=? AND revision=? AND next_scan_at=?",
        )
        .bind(workspaceId, sourceId, row.revision, retry)
        .first();
      if (!current)
        throw new DomainError(
          "revision_conflict",
          "The account check was cancelled.",
          409,
        );
    };
    await validate();
    const { records, scanId, policy, observedAt } = await readAccount(
      authority,
      owner,
      validate,
    );
    if (policy?.revision !== row.revision)
      throw new DomainError("revision_conflict", "Account changed.", 409);
    const baseline: DiscoveredRepository[] = JSON.parse(row.baseline_json);
    const candidates = compareFleetRecords(
      accountRecords(records),
      await fleetInventory(authority),
    );
    const selections = candidates
      .filter(
        (candidate) =>
          candidate.state === "new" &&
          !baseline.some(
            (old) =>
              old.githubId === candidate.provider!.githubId ||
              old.fullName.toLowerCase() ===
                candidate.provider!.fullName.toLowerCase(),
          ),
      )
      .map((row) => accountSelection(row)!);
    if (
      mode === "automatic" &&
      selections.length &&
      !missingFromAccount(baseline, records).length &&
      !candidates.some((row) => row.state === "conflict")
    ) {
      const plan = await context.fleetReconciliationPlan({
        workspaceId,
        sourceId,
        sourceRevision,
        reviewId: correlationId,
        selections,
        account: { owner, mode, scanId, policyRevision: row.revision },
      });
      await context.fleetReconciliationApply({
        workspaceId,
        planId: plan.planId,
        fingerprint: plan.fingerprint,
      });
      state = "enrolled";
      await deliverWorkspacePush(env, workspaceId);
    } else {
      const guard = authority.guard();
      const checked = await db
        .prepare(
          `UPDATE github_account_sync SET records_json=?,checked_at=?,next_scan_at=?,issue=NULL,revision=revision+1
        WHERE workspace_id=? AND source_id=? AND revision=? AND next_scan_at=? AND ${guard.sql}`,
        )
        .bind(
          JSON.stringify(records),
          observedAt,
          new Date(now() + SOURCE_LIMITS.DAY_MS).toISOString(),
          workspaceId,
          sourceId,
          row.revision,
          retry,
          ...guard.values,
        )
        .run();
      if (!checked.meta.changes)
        throw new DomainError(
          "revision_conflict",
          "Account changed during discovery.",
          409,
        );
    }
  } catch (error) {
    code = error instanceof DomainError ? error.code : "unexpected";
    state = "failed";
    const stop = [
      "revision_conflict",
      "forbidden",
      "unauthorized",
      "not_found",
    ].includes(code);
    await db
      .prepare(
        "UPDATE github_account_sync SET issue=?,next_scan_at=? WHERE workspace_id=? AND source_id=? AND revision=? AND next_scan_at=?",
      )
      .bind(
        code,
        stop ? null : retry,
        workspaceId,
        sourceId,
        row.revision,
        retry,
      )
      .run();
  } finally {
    emitDiagnostic({
      event: "hq.github.account",
      correlationId,
      state,
      code,
      elapsedMs: Math.max(0, now() - start),
    });
  }
}
