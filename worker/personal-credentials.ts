import { z } from "zod";
import { AUTOMATION_LIMITS } from "../shared/automation";
import { HQ_CREDENTIAL_PREFIX } from "../shared/credentials";
import { CAPABILITY, idSchema, LIMITS, workspaceInput } from "../shared/domain";
import {
  PERSONAL_CREDENTIAL_LIMITS,
  PERSONAL_CREDENTIAL_SCOPES,
  personalCredentialGrantPlanInput,
  personalCredentialIssueInput,
  personalCredentialPlanInput,
  personalCredentialRevokeInput,
} from "../shared/personal-credentials";
import { credentialIsCurrentSql, personalCredentialIsCurrentSql } from "./credential-expiry";
import { credentialHash } from "./credential-hash";
import { DomainError } from "./errors";
import type { WorkspaceService } from "./service";

const PLAN_KIND = Object.freeze({
  ISSUE: "personal.credential.issue",
  GRANT: "personal.credential.grant",
});
const LIVE_HUMAN = "(? IS NULL OR julianday(?) > julianday('now'))";
const LIVE_OWNERS = `NOT EXISTS (
  SELECT 1 FROM json_each(?) g WHERE NOT EXISTS (
    SELECT 1 FROM members m
    WHERE m.workspace_id=json_extract(g.value,'$.id') AND m.subject=? AND m.role='owner'
      AND m.revision=json_extract(g.value,'$.revision')
  )
)`;
const WORKSPACE_CAPACITY = `NOT EXISTS (
  SELECT 1 FROM json_each(?) g WHERE (
    SELECT count(*) FROM credentials c WHERE c.workspace_id=json_extract(g.value,'$.id')
      AND c.personal_credential_id IS NOT NULL AND c.revoked_at IS NULL AND ${credentialIsCurrentSql("?")}
  )>=?
)`;
const ACTIVE_GRANT = `EXISTS (
  SELECT 1 FROM credentials c JOIN members m ON m.workspace_id=c.workspace_id AND m.subject=c.owner_subject
  WHERE c.personal_credential_id=p.id AND c.revoked_at IS NULL
)`;
const reviewInput = z.object({
  grants: z.array(z.object({ id: idSchema, revision: z.number().int() }).strict())
    .min(1).max(PERSONAL_CREDENTIAL_LIMITS.WORKSPACES),
}).strict();

function conflict(): never {
  throw new DomainError(
    "revision_conflict",
    "The review expired, workspace access changed, or this credential was already issued. Start a new review.",
    409,
  );
}

export class PersonalCredentials {
  constructor(readonly context: WorkspaceService) {}

  private human() {
    const actor = this.context.principal;
    if (actor.tokenId || actor.scopes || (!actor.access && !this.context.development))
      throw new DomainError("forbidden", "A personal sign-in is required", 403);
    if (actor.expiresAt !== undefined && actor.expiresAt <= this.context.now())
      throw new DomainError("unauthorized", "Sign in again to continue", 401);
    return actor;
  }

  private sessionExpiry() {
    const expiry = this.context.principal.expiresAt;
    return expiry === undefined ? null : new Date(expiry).toISOString();
  }

  async list(input: unknown) {
    const { workspaceId } = workspaceInput.parse(input);
    this.human();
    await this.context.authorize(workspaceId, CAPABILITY.ADMIN);
    const { results } = await this.context.db.prepare(
      `SELECT p.id, p.name, p.owner_subject AS owner, p.created_at AS createdAt,
         p.expires_at AS expiresAt, COALESCE(c.revoked_at,p.revoked_at) AS revokedAt
       FROM credentials c JOIN personal_credentials p ON p.id=c.personal_credential_id
       WHERE c.workspace_id=? AND EXISTS (
         SELECT 1 FROM members WHERE workspace_id=c.workspace_id AND subject=? AND role='owner'
       )
       ORDER BY (p.revoked_at IS NULL AND c.revoked_at IS NULL AND ${personalCredentialIsCurrentSql("?")}) DESC,
         c.created_at DESC, p.id LIMIT ?`,
    ).bind(workspaceId, this.context.principal.subject, new Date(this.context.now()).toISOString(), PERSONAL_CREDENTIAL_LIMITS.HISTORY)
      .all<{ id: string; name: string; owner: string; createdAt: string; expiresAt: string | null; revokedAt: string | null }>();
    return results;
  }

  plan(input: unknown) {
    return this.prepareReview(personalCredentialPlanInput.parse(input), PLAN_KIND.ISSUE);
  }

  grantPlan(input: unknown) {
    return this.prepareReview(personalCredentialGrantPlanInput.parse(input), PLAN_KIND.GRANT);
  }

  private async prepareReview(
    fields: z.infer<typeof personalCredentialGrantPlanInput> | z.infer<typeof personalCredentialPlanInput>,
    kind: (typeof PLAN_KIND)[keyof typeof PLAN_KIND],
  ) {
    const actor = this.human();
    const { workspaceId } = fields;
    const { db, now } = this.context;
    const { results: memberships } = await db.prepare(
      `SELECT w.id, w.name, m.revision FROM members m JOIN workspaces w ON w.id=m.workspace_id
       WHERE m.subject=? AND m.role='owner' AND w.id IN (SELECT value FROM json_each(?))
       ORDER BY w.id`,
    ).bind(actor.subject, JSON.stringify(fields.workspaceIds))
      .all<{ id: string; name: string; revision: number }>();
    if (memberships.length !== fields.workspaceIds.length)
      throw new DomainError("forbidden", "You must be an Owner of every selected workspace", 403);
    const grants = memberships.map(({ id, revision }) => ({ id, revision }));
    const serialized = JSON.stringify({ fields, grants });
    const fingerprint = await credentialHash(serialized);
    const planId = crypto.randomUUID();
    const createdAt = new Date(now()).toISOString();
    const expiresAt = new Date(now() + LIMITS.PLAN_TTL_MS).toISOString();
    const expiry = this.sessionExpiry();
    const credential = kind === PLAN_KIND.GRANT
      ? await db.prepare(
          `SELECT id,name,expires_at AS expiresAt FROM personal_credentials p
           WHERE id=? AND owner_subject=? AND revoked_at IS NULL AND ${personalCredentialIsCurrentSql("?")} AND ${ACTIVE_GRANT}`,
        ).bind(fields.credentialId, actor.subject, createdAt)
          .first<{ id: string; name: string; expiresAt: string | null }>()
      : null;
    if (kind === PLAN_KIND.GRANT) {
      if (!credential)
        throw new DomainError("not_found", "Active personal credential not found", 404);
      const conflictGrant = await db.prepare(
        `SELECT 1 FROM credentials WHERE personal_credential_id=?
         AND workspace_id IN (SELECT value FROM json_each(?))`,
      ).bind(credential.id, JSON.stringify(fields.workspaceIds)).first();
      if (conflictGrant)
        throw new DomainError("conflict", "Choose workspaces that have never been granted to this credential", 409);
    }
    const credentialAvailable = kind === PLAN_KIND.ISSUE
      ? "NOT EXISTS (SELECT 1 FROM personal_credentials WHERE id=?)"
      : `EXISTS (SELECT 1 FROM personal_credentials p WHERE id=? AND owner_subject=?
           AND revoked_at IS NULL AND ${personalCredentialIsCurrentSql("?")} AND ${ACTIVE_GRANT})`;
    const credentialArgs = kind === PLAN_KIND.ISSUE
      ? [fields.credentialId]
      : [fields.credentialId, actor.subject, createdAt];
    const result = await db.prepare(
      `INSERT INTO action_plans (id,workspace_id,actor_subject,kind,input_json,fingerprint,created_at,expires_at)
       SELECT ?,?,?,?,?,?,?,? WHERE ${LIVE_HUMAN} AND ${LIVE_OWNERS}
         AND ${credentialAvailable}
         AND (SELECT count(*) FROM action_plans WHERE workspace_id=? AND actor_subject=?
           AND kind=? AND applied_at IS NULL AND expires_at>?) < ?`,
    ).bind(
      planId, workspaceId, actor.subject, kind, serialized, fingerprint, createdAt, expiresAt,
      expiry, expiry, JSON.stringify(grants), actor.subject, ...credentialArgs,
      workspaceId, actor.subject, kind, createdAt, AUTOMATION_LIMITS.PENDING_PLANS,
    ).run();
    if (!result.meta.changes) conflict();
    return {
      ...fields,
      planId,
      fingerprint,
      actor: actor.displayName,
      workspaces: memberships.map(({ id, name }) => ({ id, name })),
      ...(credential ? { credential } : {}),
      scopes: PERSONAL_CREDENTIAL_SCOPES,
      expiresAt,
    };
  }

  private async reviewed<Fields extends z.infer<typeof personalCredentialGrantPlanInput>>(
    input: unknown,
    kind: (typeof PLAN_KIND)[keyof typeof PLAN_KIND],
    fieldsSchema: z.ZodType<Fields>,
  ) {
    const { workspaceId, planId, fingerprint } = personalCredentialIssueInput.parse(input);
    const actor = this.human();
    const createdAt = new Date(this.context.now()).toISOString();
    const predicate = `id=? AND workspace_id=? AND actor_subject=? AND kind=? AND fingerprint=?
      AND applied_at IS NULL AND expires_at>? AND julianday(expires_at)>julianday('now')`;
    const values = [planId, workspaceId, actor.subject, kind, fingerprint, createdAt];
    const plan = await this.context.db.prepare(
      `SELECT input_json AS input FROM action_plans WHERE ${predicate}`,
    ).bind(...values).first<{ input: string }>();
    if (!plan || await credentialHash(plan.input) !== fingerprint) conflict();

    const { fields, grants } = reviewInput.extend({ fields: fieldsSchema }).parse(JSON.parse(plan.input));
    if (
      fields.workspaceId !== workspaceId ||
      grants.length !== fields.workspaceIds.length ||
      new Set(grants.map(({ id }) => id)).size !== grants.length ||
      !grants.every(({ id }) => fields.workspaceIds.includes(id))
    ) conflict();
    const expiry = this.sessionExpiry();
    const serialized = JSON.stringify(grants);
    return {
      actor, createdAt, fields, planId,
      guard: {
        sql: `${LIVE_HUMAN} AND ${LIVE_OWNERS} AND ${WORKSPACE_CAPACITY}
          AND EXISTS (SELECT 1 FROM action_plans WHERE ${predicate} AND input_json=?)`,
        values: [
          expiry, expiry, serialized, actor.subject,
          serialized, createdAt, PERSONAL_CREDENTIAL_LIMITS.ACTIVE_PER_WORKSPACE,
          ...values, plan.input,
        ],
      },
    };
  }

  private writeGrants(
    workspaceIds: string[],
    credentialId: string,
    planId: string,
    writeId: string,
    timestamp: string,
    displayName: string,
    kind: (typeof PLAN_KIND)[keyof typeof PLAN_KIND],
  ) {
    const { db } = this.context;
    const rows = workspaceIds.map((workspaceId) => ({
      workspaceId,
      id: crypto.randomUUID(),
      // Grant rows use existing workspace authorization but never authenticate directly
      hashPlaceholder: crypto.randomUUID(),
    }));
    return [
      db.prepare(
        `INSERT INTO credentials (id,workspace_id,owner_subject,name,token_hash,scopes_json,created_at,expires_at,personal_credential_id,write_id)
         SELECT json_extract(g.value,'$.id'),json_extract(g.value,'$.workspaceId'),
           p.owner_subject,p.name,json_extract(g.value,'$.hashPlaceholder'),?,?,p.expires_at,p.id,?
         FROM personal_credentials p, json_each(?) g WHERE p.id=? AND p.grant_write_id=?`,
      ).bind(JSON.stringify(PERSONAL_CREDENTIAL_SCOPES), timestamp, writeId, JSON.stringify(rows), credentialId, writeId),
      db.prepare(
        `UPDATE action_plans SET applied_at=? WHERE id=? AND EXISTS (
           SELECT 1 FROM personal_credentials WHERE id=? AND grant_write_id=?
         )`,
      ).bind(timestamp, planId, credentialId, writeId),
      db.prepare(
        `INSERT INTO activity (id,workspace_id,actor_subject,actor_name,type,title,summary,created_at)
         SELECT lower(hex(randomblob(16))),c.workspace_id,p.owner_subject,?,?,?,
           p.name || CASE WHEN p.expires_at IS NULL THEN ' (no expiry)' ELSE '' END,?
         FROM credentials c JOIN personal_credentials p ON p.id=c.personal_credential_id
         WHERE p.id=? AND c.write_id=?`,
      ).bind(
        displayName,
        kind === PLAN_KIND.ISSUE ? "personal.credential.issued" : "personal.credential.granted",
        kind === PLAN_KIND.ISSUE ? "Personal credential issued" : "Personal credential access granted",
        timestamp, credentialId, writeId,
      ),
    ];
  }

  async issue(input: unknown) {
    const { actor, fields, planId, createdAt, guard } = await this.reviewed(
      input, PLAN_KIND.ISSUE, personalCredentialPlanInput,
    );
    const expiresAt = fields.expiresInDays === null
      ? null
      : new Date(this.context.now() + fields.expiresInDays * AUTOMATION_LIMITS.DAY_MS).toISOString();
    const token = HQ_CREDENTIAL_PREFIX.PERSONAL + Array.from(
      crypto.getRandomValues(new Uint8Array(32)),
      (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");
    const writeId = crypto.randomUUID();
    const results = await this.context.db.batch([
      this.context.db.prepare(
        `INSERT INTO personal_credentials (id,owner_subject,name,token_hash,created_at,expires_at,grant_write_id)
         SELECT ?,?,?,?,?,?,? WHERE ${guard.sql} ON CONFLICT (id) DO NOTHING`,
      ).bind(
        fields.credentialId, actor.subject, fields.name, await credentialHash(token),
        createdAt, expiresAt, writeId, ...guard.values,
      ),
      ...this.writeGrants(fields.workspaceIds, fields.credentialId, planId, writeId, createdAt, actor.displayName, PLAN_KIND.ISSUE),
    ]);
    if (!results[0]?.meta.changes) conflict();
    return {
      credential: {
        id: fields.credentialId,
        name: fields.name,
        owner: actor.subject,
        workspaceIds: fields.workspaceIds,
        scopes: PERSONAL_CREDENTIAL_SCOPES,
        createdAt,
        expiresAt,
      },
      token,
    };
  }

  async grantApply(input: unknown) {
    const { actor, fields, planId, createdAt, guard } = await this.reviewed(
      input, PLAN_KIND.GRANT, personalCredentialGrantPlanInput,
    );
    const writeId = crypto.randomUUID();
    const results = await this.context.db.batch([
      this.context.db.prepare(
        `UPDATE personal_credentials AS p SET grant_write_id=?
         WHERE id=? AND owner_subject=? AND revoked_at IS NULL
           AND ${personalCredentialIsCurrentSql("?", true)}
           AND ${ACTIVE_GRANT} AND ${guard.sql}
           AND NOT EXISTS (
             SELECT 1 FROM credentials WHERE personal_credential_id=p.id
               AND workspace_id IN (SELECT value FROM json_each(?))
           )
           AND (SELECT count(*) FROM credentials WHERE personal_credential_id=p.id)+?<=?`,
      ).bind(
        writeId, fields.credentialId, actor.subject, createdAt, ...guard.values,
        JSON.stringify(fields.workspaceIds), fields.workspaceIds.length, PERSONAL_CREDENTIAL_LIMITS.WORKSPACES,
      ),
      ...this.writeGrants(fields.workspaceIds, fields.credentialId, planId, writeId, createdAt, actor.displayName, PLAN_KIND.GRANT),
    ]);
    if (!results[0]?.meta.changes) conflict();
    return { id: fields.credentialId, grantedWorkspaceIds: fields.workspaceIds };
  }

  async revoke(input: unknown) {
    const { workspaceId, credentialId, allWorkspaces } = personalCredentialRevokeInput.parse(input);
    const actor = this.human();
    const { db, now } = this.context;
    const expiry = this.sessionExpiry();
    const timestamp = new Date(now()).toISOString();
    const access = allWorkspaces
      ? "p.owner_subject=?"
      : `(p.owner_subject=? OR EXISTS (
           SELECT 1 FROM members WHERE workspace_id=c.workspace_id AND subject=? AND role='owner'
         ))`;
    const subjectArgs = allWorkspaces ? [actor.subject] : [actor.subject, actor.subject];
    const found = await db.prepare(
      `SELECT p.id FROM personal_credentials p JOIN credentials c ON c.personal_credential_id=p.id
       WHERE p.id=? AND c.workspace_id=? AND ${access}`,
    ).bind(credentialId, workspaceId, ...subjectArgs).first();
    if (!found) throw new DomainError("not_found", "Personal credential not found", 404);
    const writeId = crypto.randomUUID();
    const revokeGrants = db.prepare(
      `UPDATE credentials SET revoked_at=?,write_id=? WHERE id IN (
         SELECT c.id FROM credentials c JOIN personal_credentials p ON p.id=c.personal_credential_id
         WHERE p.id=? AND c.revoked_at IS NULL AND (?=1 OR c.workspace_id=?)
           AND ${access} AND ${LIVE_HUMAN}
       ) RETURNING workspace_id AS workspaceId`,
    ).bind(timestamp, writeId, credentialId, Number(Boolean(allWorkspaces)), workspaceId, ...subjectArgs, expiry, expiry);
    const results = await db.batch<{ workspaceId: string }>([
      revokeGrants,
      ...(allWorkspaces ? [
        db.prepare(
          `UPDATE personal_credentials SET revoked_at=? WHERE id=? AND owner_subject=?
           AND revoked_at IS NULL AND ${LIVE_HUMAN}`,
        ).bind(timestamp, credentialId, actor.subject, expiry, expiry),
      ] : []),
      db.prepare(
        `INSERT INTO activity (id,workspace_id,actor_subject,actor_name,type,title,summary,created_at)
         SELECT lower(hex(randomblob(16))),c.workspace_id,?,?,'personal.credential.revoked',
           'Personal credential access revoked',p.name,?
         FROM credentials c JOIN personal_credentials p ON p.id=c.personal_credential_id
         WHERE p.id=? AND c.write_id=?`,
      ).bind(actor.subject, actor.displayName, timestamp, credentialId, writeId),
    ]);
    const revokedWorkspaceIds = results[0].results.map(({ workspaceId }) => workspaceId).sort();
    if (!revokedWorkspaceIds.length) {
      this.human();
      const satisfied = await db.prepare(
        `SELECT 1 FROM personal_credentials p JOIN credentials c ON c.personal_credential_id=p.id
         WHERE p.id=? AND c.workspace_id=? AND ${access} AND ${LIVE_HUMAN}
           AND (p.revoked_at IS NOT NULL OR (?=0 AND c.revoked_at IS NOT NULL))`,
      ).bind(credentialId, workspaceId, ...subjectArgs, expiry, expiry, Number(Boolean(allWorkspaces))).first();
      if (!satisfied) conflict();
    }
    return { id: credentialId, revokedWorkspaceIds };
  }
}
