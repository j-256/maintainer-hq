import assert from "node:assert/strict";
import { test } from "node:test";
import { hookResultSchemas, type HookCommand, type HookResult } from "../shared/hooks";
import { handoffDemoEnvironment } from "../worker/hook-handoff-demo";
import type { Env } from "../worker/types";

test("demo routing reaches coverage only after apply and rejects stale reviews", async () => {
  const env = await handoffDemoEnvironment({
    HQ_HANDOFF_DEMO: "true",
    HQ_DB: { prepare: () => ({ first: async () => ({}), run: async () => ({}) }) },
  } as unknown as Env);
  const provider = Reflect.get(env, "HOOKRELAY_HANDOFF_DEMO");
  async function call<K extends HookCommand>(command: K, fields: object): Promise<HookResult<K>> {
    const body = JSON.stringify({ command, input: { workspaceId: "development", ...fields } });
    const response = await provider.fetch("", { body });
    assert.equal(response.status, 200);
    return hookResultSchemas[command].parse((await response.json()).result) as HookResult<K>;
  }

  const repository = "example/demo";
  const audit = () => call("github_repository_audit", { repository });
  const { revision, repositoryId, nodeId } = await audit();
  const install = await call("github_setup_plan", {
    planId: crypto.randomUUID(), repository, revision, audit: { repositoryId, nodeId, profile: "stars" },
    name: "github:example/demo:stars", events: ["star"], sinks: ["discord:github-stars"],
  });
  await call("github_setup_apply", { planId: install.planId });
  const before = await audit();
  const resourceId = install.resourceId;
  const plan = () => call("configuration_policy_plan", {
    planId: crypto.randomUUID(), authorityId: before.authorityId, revision: before.revision, resourceId,
    policy: { enabled: false, sinks: [], filter: null, sinkFilters: {} },
  });
  const first = await plan();
  const other = await plan();
  assert.equal((await audit()).routes[0]?.configured, true);
  const apply = () => call("configuration_policy_apply", { planId: first.planId });
  const accepted = await apply();
  assert.equal(accepted.status, "accepted");
  assert.deepEqual(await apply(), accepted);
  assert.deepEqual(await call("configuration_policy_get", { planId: first.planId }), accepted);
  assert.equal((await call("configuration_policy_apply", { planId: other.planId })).status, "conflict");
  assert.deepEqual((await call("configuration_subscription", { resourceId })).policy, first.after);
  const after = await audit();
  assert.equal(after.revision, before.revision + 1);
  assert.equal(after.routes[0]?.configured, false);
  assert.equal(after.routes[0]?.destinations, 0);
});
