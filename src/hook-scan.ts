import { LIMITS, type Repository } from "../shared/domain";
import { AUDIT_LIMITS, type AuditPage, type AuditRow } from "../shared/hook-audit";
import type { HookConnection } from "../shared/hooks";
import { command } from "./lib/api";

export type HookScan = { total: number; items: AuditRow[] };

export async function scanHooks(
  workspaceId: string,
  connection: HookConnection,
  signal: AbortSignal,
  progress: (scan: HookScan) => void,
): Promise<HookScan> {
  const repositories = await command<Repository[]>("repositories_list", { workspaceId }, signal);
  signal.throwIfAborted();
  const total = repositories.length;
  if (total > LIMITS.MAX_REPOSITORIES || repositories.some(repo => repo.workspaceId !== workspaceId || !repo.id) ||
      new Set(repositories.map(repo => repo.id)).size !== total)
    throw new Error("Could not confirm the repository list. Refresh the workspace and scan again.");

  const stop = new AbortController();
  const requestSignal = AbortSignal.any([signal, stop.signal]);
  const items: AuditRow[] = [];
  let next = 0;
  let throttled = false;
  progress({ total, items: [] });

  async function checkNext() {
    while (next < total && !throttled) {
      const repo = repositories[next++];
      const page = await command<AuditPage>("hooks_audit", {
        workspaceId, connectionId: connection.id, repositoryId: repo.id,
      }, requestSignal);
      requestSignal.throwIfAborted();
      const row = page.items[0];
      if (page.connectionRevision !== connection.revision || page.nextCursor !== null || page.items.length !== 1 ||
          row.id !== repo.id || row.fullName !== repo.fullName || row.revision !== repo.revision)
        throw new Error("The repository or connection changed. Scan again.");
      if (row.failure === "rate_limited") throttled = true;
      items.push(row);
      progress({ total, items: [...items] });
    }
  }

  try {
    // Keep the same provider concurrency as a paginated audit
    await Promise.all(Array.from({ length: Math.min(total, AUDIT_LIMITS.PAGE) }, checkNext));
    return { total, items };
  } finally {
    stop.abort();
  }
}
