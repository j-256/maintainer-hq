import { applyD1Migrations, env } from "cloudflare:test";
import { expect, it } from "vitest";

const bindings = env as unknown as {
  HQ_DB: D1Database;
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

it("preserves populated workspace grants and their change tracking when adding custom profiles", async () => {
  const { HQ_DB: db, TEST_MIGRATIONS: migrations } = bindings;
  const index = migrations.findIndex((migration) =>
    migration.name === "0049_automation_credential_scopes.sql",
  );
  expect(index).toBeGreaterThan(0);
  await applyD1Migrations(db, migrations.slice(0, index));
  await db.batch([
    db.prepare("INSERT INTO workspaces (id,name,created_at) VALUES ('upgrade','Upgrade','2026-01-01')"),
    db.prepare("INSERT INTO members (workspace_id,subject,display_name,role) VALUES ('upgrade','owner','Owner','owner')"),
    db.prepare("INSERT INTO connections (id,workspace_id,name,provider) VALUES ('source','upgrade','Source','local')"),
    db.prepare("INSERT INTO personal_credentials (id,owner_subject,name,token_hash,created_at) VALUES ('personal','owner','Personal','personal-hash','2026-01-01')"),
    db.prepare(`INSERT INTO credentials
      (id, workspace_id, owner_subject, name, token_hash, scopes_json, source_id, created_at, expires_at, revoked_at, write_id, automation_profile, reporter_id, personal_credential_id)
      VALUES
      ('reader','upgrade','owner','Reader','reader-hash','["read"]',NULL,'2026-01-01',NULL,NULL,'reader-write','reader',NULL,NULL),
      ('reporter','upgrade','owner','Reporter','reporter-hash','["activity:write","goals:write"]',NULL,'2026-01-01','2099-01-01','2026-01-02','reporter-write','reporter','agent',NULL),
      ('scheduler','upgrade','owner','Scheduler','scheduler-hash','["github-source:schedule"]',NULL,'2026-01-01','2099-01-01',NULL,'scheduler-write',NULL,NULL,NULL),
      ('personal-grant','upgrade','owner','Personal','personal-grant-hash','["read","metadata:write"]',NULL,'2026-01-01',NULL,NULL,'personal-write',NULL,NULL,'personal'),
      ('publisher','upgrade','owner','Publisher','publisher-hash','["observations:publish"]','source','2026-01-01','2099-01-01',NULL,'publisher-write',NULL,NULL,NULL)`),
  ]);
  const rows = () => db.prepare("SELECT * FROM credentials ORDER BY id").all();
  const tables = ["workspace_push_outbox", "workspace_sync_clock", "workspace_transfer_clock"] as const;
  const clocks = () => Promise.all(tables.map((table) =>
    db.prepare("SELECT * FROM " + table + " WHERE workspace_id='upgrade'").first(),
  ));
  const before = await rows();
  const beforeClocks = await clocks();
  await applyD1Migrations(db, migrations.slice(index));
  expect((await rows()).results).toEqual(before.results);
  expect(await clocks()).toEqual(beforeClocks);
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([]);

  const custom = db.prepare(`INSERT INTO credentials
    (id,workspace_id,owner_subject,name,token_hash,scopes_json,created_at,expires_at,automation_profile)
    VALUES ('custom','upgrade','owner','Custom','custom-hash','["read","github-source:schedule"]','2026-01-01',?,'custom')`);
  await expect(custom.bind(null).run()).rejects.toThrow(/CHECK constraint/);
  await custom.bind("2099-01-01").run();
  const [push, sync, transfer] = await clocks();
  expect(push).toMatchObject({ revision: Number(beforeClocks[0]?.revision) + 1 });
  expect(sync).toMatchObject({ cursor: Number(beforeClocks[1]?.cursor) + 1 });
  expect(transfer).toMatchObject({ revision: Number(beforeClocks[2]?.revision) + 1 });
});
