import { AUDIT_LIMITS, assessHooks, hookAuditInput, isAuditExclusion, type AuditPage, type AuditRepository, type AuditFailure } from "../shared/hook-audit";
import { LIMITS } from "../shared/domain";
import { authorizeHooks } from "./hook-authority";
import { HookProviderError, callHookProvider, hookProviderActor } from "./hook-client";
import { HooksService } from "./hooks";
import type { WorkspaceService } from "./service";
import { emitDiagnostic } from "./diagnostics";
import { DomainError } from "./errors";

const repositories = `SELECT r.id, r.full_name AS fullName, r.revision, r.lifecycle,
  json_extract(r.expectations_json, '$.hooks') AS expectation,
  (SELECT json_group_array(resource_key) FROM (
    SELECT resource_key FROM repository_resource_links WHERE workspace_id=r.workspace_id
    AND repository_id=r.id AND kind='hook' AND connection_id=? ORDER BY resource_key LIMIT ?
  )) AS links,
  (SELECT json_group_array(DISTINCT github_id) FROM github_repository_identities
    WHERE workspace_id=r.workspace_id AND repository_id=r.id) AS identities
  FROM repositories r WHERE r.workspace_id=? AND r.id>? AND (? IS NULL OR r.id=?)
  ORDER BY r.id LIMIT ?`;
type RecordRow = Omit<AuditRepository, "linked"> & { links: string; identities: string };

function failureKind(error: unknown): AuditFailure {
  if (error instanceof DomainError && error.code === "hooks_provider_timeout") return "unavailable";
  if (!(error instanceof HookProviderError)) throw error;
  switch (error.providerCode) {
    case "github_denied": return error.auditReason ?? "denied";
    case "github_rate_limited": return "rate_limited";
    case "validation": return "unsupported";
    default: return "unavailable";
  }
}

export async function auditHooks(context: WorkspaceService, input: unknown): Promise<AuditPage> {
  const { workspaceId, connectionId, repositoryId, after, profiles } = hookAuditInput.parse(input);
  const started = context.now();
  const correlationId = crypto.randomUUID();
  const member = await authorizeHooks(context, workspaceId);
  const hooks = new HooksService(context);
  const { row, provider } = await hooks.active(workspaceId, connectionId);
  const actor = await hookProviderActor(context.principal.subject);
  const read = async () => (await context.db.prepare(repositories)
    .bind(connectionId, AUDIT_LIMITS.LINKS + 1, workspaceId, after ?? "", repositoryId ?? null,
      repositoryId ?? null, AUDIT_LIMITS.PAGE + 1).all<RecordRow>()).results;
  const records = await read();
  if (repositoryId && !records.length) throw new DomainError("not_found", "Repository not found.", 404);
  const items = await Promise.all(records.slice(0, AUDIT_LIMITS.PAGE).map(async ({ links, identities, ...record }) => {
    const repo = { ...record, linked: JSON.parse(links) as string[] };
    if (repo.linked.length > AUDIT_LIMITS.LINKS) return assessHooks(repo, null, "limited");
    try {
      const { result } = await callHookProvider(provider, "github_repository_audit", workspaceId, actor,
        { repository: repo.fullName, linked: repo.linked });
      if (result.repository !== repo.fullName ||
          (JSON.parse(identities) as string[]).some(id => id !== result.nodeId) ||
          Math.abs(context.now() - Date.parse(result.observedAt)) > LIMITS.FUTURE_SKEW_MS)
        throw new HookProviderError("metadata_invalid");
      return assessHooks(repo, result, result.complete ? null : "limited", profiles);
    } catch (error) {
      return assessHooks(repo, null, failureKind(error));
    }
  }));
  if (JSON.stringify(records) !== JSON.stringify(await read()))
    throw new DomainError("revision_conflict", "Repositories or links changed during the audit. Scan again.", 409);
  await hooks.unchanged(workspaceId, row);
  if (member !== await authorizeHooks(context, workspaceId))
    throw new DomainError("revision_conflict", "Workspace access changed. Scan again.", 409);
  const failed = items.flatMap(({ failure }) => failure && !isAuditExclusion(failure) ? [failure] : []);
  if (failed.length) emitDiagnostic({
    event: "hq.hooks.audit", workspaceId, connectionId, correlationId, elapsedMs: context.now() - started,
    checked: items.length, failed: failed.length, reasons: [...new Set(failed)],
  });
  return { items, connectionRevision: row.revision, correlationId,
    nextCursor: records.length > AUDIT_LIMITS.PAGE ? items.at(-1)!.id : null };
}
