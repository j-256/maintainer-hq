import { applyD1Migrations, env } from "cloudflare:test";
import { beforeAll, expect, it } from "vitest";
import { CAPABILITY, DEFAULT_EXPECTATIONS } from "../shared/domain";
import { PERSONAL_CREDENTIAL_LIMITS } from "../shared/personal-credentials";
import { createApplication } from "../worker/app";
import { createProductionPrincipalResolver } from "../worker/auth";
import { credentialHash } from "../worker/credential-hash";
import type { Env } from "../worker/types";

const bindings = env as unknown as Env & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = bindings.HQ_DB;
const token = "hqu_" + "a".repeat(64);
const resolvePrincipal = createProductionPrincipalResolver();
const app = createApplication(resolvePrincipal);

beforeAll(() => applyD1Migrations(db, bindings.TEST_MIGRATIONS));

async function request(path: string, input?: unknown, bearer = token) {
  return app.fetch(
    new Request("https://hq.example" + path, {
      method: input === undefined ? "GET" : "POST",
      headers: {
        Authorization: "Bearer " + bearer,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: input === undefined ? undefined : JSON.stringify(input),
    }),
    bindings,
  );
}

it("uses the same personal bearer with separate live grants and write authority", async () => {
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  await db.batch([
    db.prepare(
      "INSERT INTO workspaces (id,name,created_at) VALUES ('alpha','Alpha',?),('beta','Beta',?),('gamma','Gamma',?)",
    ).bind(createdAt, createdAt, createdAt),
    db.prepare(
      "INSERT INTO members (workspace_id,subject,display_name,role) VALUES ('alpha','james','James','owner'),('beta','james','James','owner'),('beta','other','Other','owner'),('gamma','james','James','owner')",
    ),
    db.prepare(
      "INSERT INTO projects (id,workspace_id,name,description) VALUES ('project-alpha','alpha','Alpha',''),('project-beta','beta','Beta','')",
    ),
    db.prepare(
      "INSERT INTO personal_credentials (id,owner_subject,name,token_hash,created_at,expires_at) VALUES ('personal','james','Codex',?,?,?)",
    ).bind(await credentialHash(token), createdAt, expiresAt),
    ...["alpha", "beta"].map((id) =>
      db.prepare(
        "INSERT INTO credentials (id,workspace_id,owner_subject,name,token_hash,scopes_json,created_at,expires_at,personal_credential_id) VALUES (?,?, 'james','Codex',?,?,?,?,'personal')",
      ).bind("grant-" + id, id, "hash-" + id, JSON.stringify([CAPABILITY.READ, CAPABILITY.EDIT]), createdAt, expiresAt),
    ),
  ]);

  const create = (workspaceId: string, name: string) =>
    request("/api/commands/repository_create", {
      workspaceId,
      repository: {
        fullName: "owner/" + name,
        description: "",
        classification: "watchlist",
        lifecycle: "active",
        projectId: "project-" + workspaceId,
        expectations: DEFAULT_EXPECTATIONS,
      },
    });

  const session = await request("/api/session");
  expect(session.status).toBe(200);
  expect(await session.json()).toMatchObject({
    workspaces: [{ id: "alpha" }, { id: "beta" }],
  });
  expect((await create("alpha", "a")).status).toBe(200);
  expect((await create("beta", "b")).status).toBe(200);
  const toolResponse = await request("/mcp", {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: {
      name: "workspace_view",
      arguments: { workspaceId: "beta", view: "workspace" },
    },
  });
  expect(toolResponse.status).toBe(200);
  const rpc = await toolResponse.json() as { result: { content: { text: string }[] } };
  expect(JSON.parse(rpc.result.content[0].text)).toMatchObject({
    workspace: { id: "beta" },
    capabilities: [CAPABILITY.READ, CAPABILITY.EDIT],
  });
  expect(
    (await request("/api/commands/workspace_view", { workspaceId: "gamma", view: "workspace" })).status,
  ).toBe(404);
  expect(
    (await request("/api/commands/members_list", { workspaceId: "alpha" })).status,
  ).toBe(403);

  await db.prepare(
    "UPDATE members SET role='viewer', revision=revision+1 WHERE workspace_id='beta' AND subject='james'",
  ).run();
  expect((await create("beta", "denied")).status).toBe(403);
  expect((await request("/api/commands/workspace_view", { workspaceId: "beta", view: "workspace" })).status).toBe(200);

  let authReads = 0;
  const sessionDuringRevocation = createApplication(async (input, env) => {
    const principal = await resolvePrincipal(input, env);
    if (++authReads === 1)
      await db.prepare("UPDATE credentials SET revoked_at=? WHERE id='grant-alpha'").bind(createdAt).run();
    return principal;
  });
  const survivingSession = await sessionDuringRevocation.fetch(new Request("https://hq.example/api/session", {
    headers: { Authorization: "Bearer " + token },
  }), bindings);
  expect(survivingSession.status).toBe(200);
  expect(await survivingSession.json()).toMatchObject({ workspaces: [{ id: "beta", role: "viewer" }] });
  expect(
    (await request("/api/commands/workspace_view", { workspaceId: "alpha", view: "workspace" })).status,
  ).toBe(404);
  const expiredAt = new Date(Date.now() - 1000).toISOString();
  await db.batch([
    db.prepare("UPDATE personal_credentials SET expires_at=? WHERE id='personal'").bind(expiredAt),
    db.prepare("UPDATE credentials SET expires_at=? WHERE id='grant-beta'").bind(expiredAt),
  ]);
  expect((await request("/api/session")).status).toBe(401);
});

it("issues exactly the reviewed workspaces and lets an administrator revoke only their grant", async () => {
  const timestamp = new Date().toISOString();
  await db.batch([
    db.prepare(
      "INSERT INTO workspaces (id,name,created_at) VALUES ('north','North',?),('south','South',?),('east','East',?)",
    ).bind(timestamp, timestamp, timestamp),
    db.prepare(
      "INSERT INTO members (workspace_id,subject,display_name,role) VALUES ('north','james','James','owner'),('south','james','James','owner'),('south','other','Other','owner'),('east','james','James','owner')",
    ),
  ]);

  const human = createApplication(async (req) => ({
    subject: req.headers.get("X-Test-Subject") ?? "james",
    displayName: "Test operator",
    access: { issuer: "https://access.example", audience: "test" },
  }));
  const command = async (name: string, input: unknown, subject = "james") =>
    human.fetch(new Request("https://hq.example/api/commands/" + name, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://hq.example",
        "X-Test-Subject": subject,
      },
      body: JSON.stringify(input),
    }), bindings);

  const workspaceId = "north";
  const fields = {
    workspaceId,
    credentialId: "test-personal",
    name: "Codex",
    workspaceIds: [workspaceId, "south"],
    expiresInDays: null,
  };
  const planResponse = await command("personal_credential_plan", fields);
  expect(planResponse.status).toBe(200);
  const plan = await planResponse.json() as { planId: string; fingerprint: string };
  const issue = { workspaceId, planId: plan.planId, fingerprint: plan.fingerprint };

  await db.prepare(
    "UPDATE members SET role='operator', revision=revision+1 WHERE workspace_id='south' AND subject='james'",
  ).run();
  expect((await command("personal_credential_issue", issue)).status).toBe(409);
  await db.prepare(
    "UPDATE members SET role='owner', revision=revision+1 WHERE workspace_id='south' AND subject='james'",
  ).run();

  const freshReview = await (await command("personal_credential_plan", fields)).json() as typeof plan;
  const approved = { workspaceId, planId: freshReview.planId, fingerprint: freshReview.fingerprint };
  const issueResponse = await command("personal_credential_issue", approved);
  expect(issueResponse.status).toBe(200);
  const { token: issued, credential } = await issueResponse.json() as {
    token: string; credential: { expiresAt: string | null };
  };
  expect(credential.expiresAt).toBeNull();
  expect(issued).toMatch(/^hqu_[a-f0-9]{64}$/);
  expect((await command("personal_credential_issue", approved)).status).toBe(409);
  expect(
    (await request("/api/commands/workspace_view", { workspaceId: "south", view: "workspace" }, issued)).status,
  ).toBe(200);

  const grantReview = await command("personal_credential_grant_plan", {
    workspaceId: "east",
    credentialId: fields.credentialId,
    workspaceIds: ["east"],
  });
  expect(grantReview.status).toBe(200);
  const grantPlan = await grantReview.json() as typeof plan;
  expect(grantPlan).toMatchObject({
    credential: { id: fields.credentialId, name: fields.name, expiresAt: null },
  });
  const extraGrant = { workspaceId: "east", planId: grantPlan.planId, fingerprint: grantPlan.fingerprint };
  expect((await command("personal_credential_grant_apply", extraGrant)).status).toBe(200);
  expect((await command("personal_credential_grant_apply", extraGrant)).status).toBe(409);
  expect((await command("personal_credential_grant_plan", {
    workspaceId: "east", credentialId: fields.credentialId, workspaceIds: ["east"],
  })).status).toBe(409);
  expect(
    (await request("/api/commands/workspace_view", { workspaceId: "east", view: "workspace" }, issued)).status,
  ).toBe(200);

  expect((await request("/api/commands/project_create", {
    workspaceId: "east",
    name: "Permanent grant",
    description: "",
  }, issued)).status).toBe(200);
  const revoke = { workspaceId: "south", credentialId: fields.credentialId };
  expect((await command("personal_credential_revoke", { ...revoke, allWorkspaces: true }, "other")).status).toBe(404);
  expect((await command("personal_credential_revoke", revoke, "other")).status).toBe(200);
  const session = await request("/api/session", undefined, issued);
  expect(await session.json()).toMatchObject({ workspaces: [{ id: "east" }, { id: "north" }] });
  const later = new Date(Date.now() + 60_000).toISOString();
  await db.batch([
    db.prepare(
      `WITH RECURSIVE sequence(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM sequence WHERE n<?)
       INSERT INTO personal_credentials (id,owner_subject,name,token_hash,created_at,expires_at,revoked_at)
       SELECT 'old-'||n,'james','History','root-'||n,?,?,? FROM sequence`,
    ).bind(PERSONAL_CREDENTIAL_LIMITS.HISTORY, later, later, later),
    db.prepare(
      `INSERT INTO credentials (id,workspace_id,owner_subject,name,token_hash,scopes_json,created_at,expires_at,revoked_at,personal_credential_id)
       SELECT 'grant-'||id,'north',owner_subject,name,'child-'||id,'["read","metadata:write"]',created_at,expires_at,revoked_at,id
       FROM personal_credentials WHERE id LIKE 'old-%'`,
    ),
  ]);
  const listing = await command("personal_credentials_list", { workspaceId });
  const listed = await listing.json() as { id: string; name: string }[];
  expect(listed[0]).toMatchObject({ id: fields.credentialId, name: fields.name });
  expect((await command("personal_credential_revoke", { ...revoke, workspaceId, allWorkspaces: true })).status).toBe(200);
  expect((await request("/api/session", undefined, issued)).status).toBe(401);
});
