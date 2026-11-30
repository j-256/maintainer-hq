import { env, applyD1Migrations } from "cloudflare:test";
import { expect, it } from "vitest";
import type { Env } from "../worker/types";

const bindings = env as unknown as Env & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const MIGRATION = "0048_permanent_personal_credentials.sql";
const PRESERVED_TABLES = [
  "personal_credentials", "credentials", "members", "activity",
  "workspace_sync_clock", "workspace_push_outbox", "workspace_transfer_clock",
] as const;

it("preserves populated credential grants and restricts null expiry to the allowed scopes", async () => {
  const db = bindings.HQ_DB;
  const index = bindings.TEST_MIGRATIONS.findIndex((migration) => migration.name === MIGRATION);
  expect(index).toBeGreaterThan(0);
  await applyD1Migrations(db, bindings.TEST_MIGRATIONS.slice(0, index));
  await db.batch([
    db.prepare("INSERT INTO workspaces (id,name,created_at) VALUES ('alpha','Alpha','2026-01-01')"),
    db.prepare("INSERT INTO members (workspace_id,subject,display_name,role) VALUES ('alpha','owner','Owner','owner')"),
    db.prepare(`INSERT INTO personal_credentials (id,owner_subject,name,token_hash,created_at,expires_at,grant_write_id)
      VALUES ('personal','owner','Personal','parent-hash','2026-01-01','2027-01-01','review')`),
    db.prepare(`INSERT INTO credentials (id,workspace_id,owner_subject,name,token_hash,scopes_json,created_at,expires_at,automation_profile,reporter_id,personal_credential_id)
      VALUES
      ('reader','alpha','owner','Reader','reader-hash','["read"]','2026-01-01',NULL,'reader',NULL,NULL),
      ('reporter','alpha','owner','Reporter','report-hash','["activity:write"]','2026-01-01','2027-01-01','reporter','agent',NULL),
      ('grant','alpha','owner','Personal','grant-hash','["read","metadata:write"]','2026-01-01','2027-01-01',NULL,NULL,'personal')`),
  ]);
  const capture = () => Promise.all(PRESERVED_TABLES.map(async (table) =>
    (await db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()).results,
  ));
  const schema = () => db.prepare(
    "SELECT type,name,sql FROM sqlite_master WHERE type IN ('trigger','index') AND sql IS NOT NULL ORDER BY type,name",
  ).all();
  const before = await capture();
  const originalSchema = (await schema()).results;
  await applyD1Migrations(db, [bindings.TEST_MIGRATIONS[index]]);
  expect(await capture()).toEqual(before);
  expect((await schema()).results).toEqual(originalSchema);
  const cursor = () => db.prepare("SELECT cursor FROM workspace_sync_clock WHERE workspace_id='alpha'").first<number>("cursor");
  const originalCursor = await cursor();
  await db.batch([
    db.prepare("UPDATE personal_credentials SET expires_at=NULL WHERE id='personal'"),
    db.prepare("UPDATE credentials SET expires_at=NULL WHERE id='grant'"),
  ]);
  expect(await cursor()).toBeGreaterThan(originalCursor!);
  await expect(db.prepare("UPDATE credentials SET expires_at=NULL WHERE id='reporter'").run()).rejects.toThrow();
  await expect(db.prepare(
    "UPDATE credentials SET scopes_json=? WHERE id='grant'",
  ).bind('["read","providers:operate"]').run()).rejects.toThrow();
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([]);
});
