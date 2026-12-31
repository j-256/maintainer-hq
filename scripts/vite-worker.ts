import type { CloudflareConfig, WorkerConfig } from "@cloudflare/vite-plugin";
import { readFileSync } from "node:fs";
import { parse, type ParseError } from "jsonc-parser";
import { portableConfig, type ReleaseProfile } from "./release-profile.ts";

const profiles = {
  production: "wrangler.jsonc",
  development: "wrangler.dev.jsonc",
  e2e: "wrangler.e2e.jsonc",
} as const;

function readWorker(path: string, entrypoint: string) {
  const errors: ParseError[] = [];
  const source = parse(readFileSync(path, "utf8"), errors, {
    allowTrailingComma: true,
  });
  if (
    errors.length ||
    source?.main !== entrypoint ||
    source.assets?.binding !== "ASSETS" ||
    source.d1_databases?.length !== 1 ||
    source.d1_databases[0].binding !== "HQ_DB" ||
    !source.d1_databases[0].database_id ||
    source.d1_databases[0].remote ||
    source.durable_objects?.bindings?.length !== 1 ||
    source.durable_objects.bindings[0].name !== "WORKSPACE_EVENTS" ||
    source.durable_objects.bindings[0].class_name !== "WorkspaceEvents"
  )
    throw new Error("Unexpected Worker entrypoint or bindings in " + path);
  return source;
}

export function viteWorker(
  mode: keyof typeof profiles,
  profile?: ReleaseProfile,
): CloudflareConfig {
  if (profile && mode !== "production")
    throw new Error("Release profiles require a production build");
  const entrypoint =
    mode === "production" ? "worker/index.ts" : "worker/development.ts";
  const reviewed = profile && portableConfig(profile);
  const source = reviewed ?? readWorker(profiles[mode], entrypoint);
  const database = source.d1_databases[0];
  const env: NonNullable<WorkerConfig["env"]> = {
    ASSETS: { type: "assets" },
    HQ_DB: {
      type: "d1",
      name: database.database_name,
      id: database.database_id,
    },
  };
  if (mode === "development" && process.env.HQ_HANDOFF_DEMO === "true")
    env.HQ_HANDOFF_DEMO = { type: "text", value: "true" };
  const push = source.durable_objects.bindings.length > 0;
  if (push)
    env.WORKSPACE_EVENTS = {
      type: "durable-object",
      worker: source.name,
      exportName: "WorkspaceEvents",
    };
  if (reviewed) {
    for (const [binding, value] of Object.entries(reviewed.vars))
      env[binding] = { type: "text", value };
    for (const { binding, service } of reviewed.services ?? [])
      env[binding] = { type: "worker", worker: service };
  }
  const telemetry = source.observability;
  return {
    ...(profile ? { accountId: profile.accountId } : {}),
    worker: {
      name: source.name,
      entrypoint,
      compatibilityDate: source.compatibility_date,
      compatibilityFlags: source.compatibility_flags,
      assets: {
        notFoundHandling: source.assets.not_found_handling,
        runWorkerFirst: source.assets.run_worker_first,
      },
      env,
      ...(push
        ? {
            exports: {
              WorkspaceEvents: { type: "durable-object", storage: "sqlite" },
            },
          }
        : {}),
      ...(mode === "production"
        ? {
            workersDev: false,
            previewUrls: false,
            limits: {
              cpuMs: source.limits.cpu_ms,
              subrequests: source.limits.subrequests,
            },
            triggers: source.triggers.crons.map((schedule: string) => ({
              type: "scheduled",
              schedule,
            })),
            observability: {
              enabled: telemetry.enabled,
              redactQueryString: telemetry.redact_query_string,
              logs: {
                enabled: telemetry.logs.enabled,
                invocationLogs: telemetry.logs.invocation_logs,
                persist: telemetry.logs.persist,
              },
              traces: telemetry.traces,
              issues: telemetry.issues,
            },
          }
        : {}),
    },
  };
}
