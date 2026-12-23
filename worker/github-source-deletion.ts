import { CAPABILITY, LIMITS } from "../shared/domain";
import {
  githubSourceDeletePlanInput,
  githubSourceDeleteApplyInput,
  type GitHubSourceDeletion,
} from "../shared/github";
import { credentialHash } from "./credential-hash";
import { DomainError } from "./errors";
import { authorizeHooks, hookActorGuard } from "./hook-authority";
import type { WorkspaceService } from "./service";

const KIND = "github.source.delete";
const MAX_PENDING = 20;

// Applied plans reserve the ID against delayed enrollment and scheduling requests
export const RETIRED_GITHUB_SOURCE = `EXISTS (SELECT 1 FROM action_plans
  WHERE workspace_id=? AND kind='${KIND}' AND applied_at IS NOT NULL
  AND json_extract(input_json,'$.sourceId')=?)`;

// Compare the same ordered snapshot inside the write, including independent account changes
const IMPACT = `SELECT json_object(
  'workspaceId',s.workspace_id,'sourceId',s.id,'revision',s.revision,'name',s.name,
  'enabled',json(iif(s.enabled,'true','false')),
  'repositories',json((SELECT json_group_array(full_name) FROM (
    SELECT r.full_name FROM source_repositories sr JOIN repositories r
    ON r.workspace_id=sr.workspace_id AND r.id=sr.repository_id
    WHERE sr.workspace_id=s.workspace_id AND sr.source_id=s.id ORDER BY r.full_name))),
  'account',json((SELECT json_object('owner',owner,'mode',mode,'revision',revision)
    FROM github_account_sync WHERE workspace_id=s.workspace_id AND source_id=s.id)),
  'memberRevision',?,'tokenId',?
) AS impact FROM connections s
WHERE s.workspace_id=? AND s.id=? AND s.provider='github' AND s.revision=?`;

function conflict() {
  return new DomainError("revision_conflict",
    "The connection, account checks, or your access changed, or the review expired. Reload and review deletion again.", 409);
}

export class GitHubSourceDeletionService {
  constructor(private readonly context: WorkspaceService) {}

  async plan(input: unknown): Promise<GitHubSourceDeletion> {
    const { workspaceId, sourceId, revision } = githubSourceDeletePlanInput.parse(input);
    const { db, principal } = this.context;
    const member = await authorizeHooks(this.context, workspaceId, CAPABILITY.ADMIN);
    const guard = hookActorGuard(this.context, workspaceId, CAPABILITY.ADMIN, member);
    const row = await db.prepare(IMPACT + " AND " + guard.sql)
      .bind(member, principal.tokenId ?? null, workspaceId, sourceId, revision, ...guard.values)
      .first<{ impact: string }>();
    if (!row) throw conflict();
    const planId = crypto.randomUUID();
    const fingerprint = await credentialHash(row.impact);
    const now = this.context.now();
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + LIMITS.PLAN_TTL_MS).toISOString();
    const scope = [workspaceId, principal.subject, KIND, createdAt];
    const [, saved] = await db.batch([
      db.prepare(`DELETE FROM action_plans WHERE id IN (SELECT id FROM action_plans
        WHERE workspace_id=? AND actor_subject=? AND kind=? AND expires_at<=?
        AND applied_at IS NULL LIMIT ?) AND ${guard.sql}`)
        .bind(...scope, MAX_PENDING, ...guard.values),
      db.prepare(`INSERT INTO action_plans(id,workspace_id,actor_subject,kind,input_json,fingerprint,created_at,expires_at)
        SELECT ?,?,?,?,?,?,?,? WHERE ${guard.sql} AND (SELECT count(*) FROM action_plans
        WHERE workspace_id=? AND actor_subject=? AND kind=? AND expires_at>? AND applied_at IS NULL)<?`)
        .bind(planId, workspaceId, principal.subject, KIND, row.impact, fingerprint,
          createdAt, expiresAt, ...guard.values, ...scope, MAX_PENDING),
    ]);
    if (!saved.meta.changes)
      throw new DomainError("review_unavailable", "Check your owner access or wait for open deletion reviews to expire.", 409);
    const { name, enabled, repositories, account } = JSON.parse(row.impact);
    return { workspaceId, sourceId, revision, name, enabled, repositories, account, planId, fingerprint, expiresAt };
  }

  async apply(input: unknown) {
    const { workspaceId, planId, fingerprint } = githubSourceDeleteApplyInput.parse(input);
    const { db, principal } = this.context;
    const member = await authorizeHooks(this.context, workspaceId, CAPABILITY.ADMIN);
    const guard = hookActorGuard(this.context, workspaceId, CAPABILITY.ADMIN, member);
    const scope = [planId, workspaceId, principal.subject, KIND, fingerprint, ...guard.values];
    const predicate = `id=? AND workspace_id=? AND actor_subject=? AND kind=? AND fingerprint=? AND ${guard.sql}`;
    const read = () => db.prepare(`SELECT input_json,applied_at FROM action_plans WHERE ${predicate}`)
      .bind(...scope).first<{ input_json: string; applied_at: string | null }>();
    const plan = await read();
    if (!plan || await credentialHash(plan.input_json) !== fingerprint) throw conflict();
    const { sourceId, revision, name } = JSON.parse(plan.input_json);
    const eventId = crypto.randomUUID();
    const now = new Date(this.context.now()).toISOString();
    const written = "EXISTS (SELECT 1 FROM activity WHERE workspace_id=? AND id=?)";
    if (!plan.applied_at) {
      // One transaction gates the audit event, cascading delete, and replay receipt
      await db.batch([
        db.prepare(`INSERT INTO activity(id,workspace_id,actor_subject,actor_name,type,title,summary,created_at,github_source_id,github_source_name)
          SELECT ?,workspace_id,actor_subject,?,'github.source.deleted','GitHub connection deleted',?,?,?,?
          FROM action_plans WHERE ${predicate} AND applied_at IS NULL AND expires_at>?
          AND julianday(expires_at)>julianday('now') AND input_json=? AND input_json=(${IMPACT})`)
          .bind(eventId, principal.displayName, name, now, sourceId, name, ...scope,
            now, plan.input_json, member, principal.tokenId ?? null, workspaceId, sourceId, revision),
        db.prepare(`DELETE FROM connections WHERE workspace_id=? AND id=? AND provider='github' AND ${written}`)
          .bind(workspaceId, sourceId, workspaceId, eventId),
        db.prepare(`UPDATE action_plans SET applied_at=? WHERE id=? AND ${written}`)
          .bind(now, planId, workspaceId, eventId),
      ]);
    }
    const appliedAt = plan.applied_at ?? (await read())?.applied_at;
    if (!appliedAt) throw conflict();
    return { workspaceId, sourceId, planId, appliedAt };
  }
}
