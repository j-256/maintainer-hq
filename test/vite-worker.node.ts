import assert from "node:assert/strict";
import { test } from "node:test";
import { readReleaseProfile } from "../scripts/release-profile.ts";
import { viteWorker } from "../scripts/vite-worker.ts";

const { profile } = await readReleaseProfile("fixtures/release-profile.json");

test("local Vite workers use the correct isolated D1 and development identity", () => {
  for (const [mode, suffix] of [
    ["development", "2"],
    ["e2e", "3"],
  ] as const) {
    const { worker } = viteWorker(mode);
    assert.equal(worker.entrypoint, "worker/development.ts");
    assert.deepEqual(worker.env?.HQ_DB, {
      type: "d1",
      name: "maintainer-hq-" + mode,
      id: "00000000-0000-0000-0000-00000000000" + suffix,
    });
    assert.equal(worker.triggers, undefined);
    assert.throws(() => viteWorker(mode, profile));
  }
});

test("Vite releases replace development bindings and enable only reviewed capabilities", () => {
  const { worker, accountId } = viteWorker("production", profile);
  assert.equal(accountId, profile.accountId);
  assert.equal(worker.entrypoint, "worker/index.ts");
  assert.equal(worker.workersDev, false);
  assert.equal(worker.previewUrls, false);
  assert.deepEqual(worker.env?.HQ_DB, {
    type: "d1",
    name: profile.databaseName,
    id: profile.databaseId,
  });
  assert.equal(worker.env?.WORKSPACE_EVENTS, undefined);
  assert.equal(worker.exports, undefined);
  assert.deepEqual(worker.triggers, []);
  assert.deepEqual(worker.assets?.runWorkerFirst, [
    "/api/*",
    "/mcp",
    "/healthz",
  ]);
  const enabled = viteWorker("production", {
    ...profile,
    workspacePush: true,
    scheduledCollection: true,
    hookrelayBindings: [
      { binding: "HOOKRELAY_PRIMARY", service: "synthetic-hookrelay" },
    ],
    monitoringBindings: [
      { binding: "MONITORING_PRIMARY", service: "synthetic-monitor" },
    ],
  }).worker;
  assert.deepEqual(enabled.env?.HOOKRELAY_PRIMARY, {
    type: "worker",
    worker: "synthetic-hookrelay",
  });
  assert.deepEqual(enabled.env?.MONITORING_PRIMARY, {
    type: "worker",
    worker: "synthetic-monitor",
  });
  assert.deepEqual(enabled.env?.WORKSPACE_EVENTS, {
    type: "durable-object",
    worker: profile.workerName,
    exportName: "WorkspaceEvents",
  });
  assert.deepEqual(enabled.triggers, [
    { type: "scheduled", schedule: "* * * * *" },
    { type: "scheduled", schedule: "*/5 * * * *" },
  ]);
});

test("the synthetic hook connection stays in the development worker", () => {
  const initial = process.env.HQ_HANDOFF_DEMO;
  try {
    process.env.HQ_HANDOFF_DEMO = "true";
    assert.deepEqual(viteWorker("development").worker.env?.HQ_HANDOFF_DEMO, { type: "text", value: "true" });
    assert.equal(viteWorker("e2e").worker.env?.HQ_HANDOFF_DEMO, undefined);
    assert.equal(viteWorker("production").worker.env?.HQ_HANDOFF_DEMO, undefined);
  } finally {
    if (initial === undefined) delete process.env.HQ_HANDOFF_DEMO;
    else process.env.HQ_HANDOFF_DEMO = initial;
  }
});
