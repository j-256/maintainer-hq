import { CAPABILITY, workspaceInput } from "../shared/domain";
import {
  triageSchema,
  triageUpdateInput,
  updateTriage,
  type TriageState,
} from "../shared/triage";
import { DomainError } from "./errors";
import { hookActorGuard, authorizeHooks } from "./hook-authority";
import type { WorkspaceService } from "./service";

export async function readTriage(
  context: WorkspaceService,
  input: unknown,
): Promise<TriageState> {
  const { workspaceId } = workspaceInput.parse(input);
  const member = await authorizeHooks(context, workspaceId);
  const guard = hookActorGuard(context, workspaceId, CAPABILITY.READ, member);
  const row = await context.db
    .prepare(
      `SELECT state_json,revision FROM personal_triage
    WHERE workspace_id=? AND subject=? AND ${guard.sql}`,
    )
    .bind(workspaceId, context.principal.subject, ...guard.values)
    .first<{ state_json: string; revision: number }>();
  return row
    ? {
        ...triageSchema.parse(JSON.parse(row.state_json)),
        revision: row.revision,
      }
    : { seen: null, marks: [], revision: 0 };
}

export async function saveTriage(
  context: WorkspaceService,
  input: unknown,
): Promise<TriageState> {
  const { workspaceId, revision, change } = triageUpdateInput.parse(input);
  const member = await authorizeHooks(
    context,
    workspaceId,
    CAPABILITY.PREFERENCES,
  );
  const previous = await readTriage(context, { workspaceId });
  const conflict = () =>
    new DomainError(
      "revision_conflict",
      "Your triage list or access changed. Reload saved choices and try again.",
      409,
    );
  if (revision !== previous.revision) throw conflict();
  const next = updateTriage(previous, change, context.now());
  const guard = hookActorGuard(
    context,
    workspaceId,
    CAPABILITY.PREFERENCES,
    member,
  );
  const result = await context.db
    .prepare(
      `INSERT INTO personal_triage(workspace_id,subject,revision,state_json)
    SELECT ?,?,?,? WHERE ${guard.sql} AND (?=0 OR EXISTS (SELECT 1 FROM personal_triage WHERE workspace_id=? AND subject=? AND revision=?))
    ON CONFLICT(workspace_id,subject) DO UPDATE SET state_json=excluded.state_json,revision=excluded.revision
    WHERE personal_triage.revision=?`,
    )
    .bind(
      workspaceId,
      context.principal.subject,
      revision + 1,
      JSON.stringify(next),
      ...guard.values,
      revision,
      workspaceId,
      context.principal.subject,
      revision,
      revision,
    )
    .run();
  if (!result.meta.changes) throw conflict();
  return { ...next, revision: revision + 1 };
}
