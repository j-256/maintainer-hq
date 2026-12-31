import { z } from "zod";
import { GITHUB_APP_LIMITS, githubAppProviderStageSchema } from "../shared/github-apps";
import { githubDiagnosticsSchema } from "../shared/github-diagnostics";
import { contextReadSchema } from "../shared/github-context";
import { DEPENDENCIES_LIMITS } from "../shared/dependencies";
import { dependencyOperationSchema, dependencyProviderDiagnosticSchema } from "../shared/dependency-operations";
import { HOOK_INVENTORY_LIMIT_REASONS } from "../shared/coverage-evidence";
import { monitorTargetScanSchema } from "../shared/monitoring";
import { dependabotEvidenceSchema } from "../shared/dependabot";

const identity = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const elapsed = z.number().int().nonnegative().max(86400000);
const manifestStageSchema = z.enum(["authenticate", "validation", "claim", "exchange", "verify_app", "persist", "complete"]);
export type GitHubAppManifestStage = z.infer<typeof manifestStageSchema>;
const context = z.object({
  runId: z.uuid(),
  workspaceId: identity,
  sourceId: identity,
  refreshId: identity,
  repositoryId: identity,
});
const diagnosticSchema = z.discriminatedUnion("event", [
  z.object({ event: z.literal("hq.github.account"), correlationId: z.uuid(), state: z.enum(["checked", "enrolled", "failed"]), code: z.string().regex(/^[a-z_]{1,80}$/).nullable(), elapsedMs: elapsed }).strict(),
  z.object({ event: z.literal("hq.monitoring.probe"), reference: z.uuid(), workspaceId: identity,
    state: z.enum(["running", "succeeded", "failed", "indeterminate"]),
    outcome: z.enum(["success", "failure"]).nullable(),
    code: z.string().regex(/^[a-z_]{1,80}$/).nullable(), elapsedMs: elapsed }).strict(),
  z.object({ event: z.literal("hq.hooks.audit"), workspaceId: identity, connectionId: identity, correlationId: z.uuid(),
    elapsedMs: elapsed, checked: z.number().int().nonnegative(), failed: z.number().int().positive(),
    reasons: z.array(z.enum(["denied", "limited", "unavailable", "unsupported", "rate_limited"])).max(5) }).strict(),
  z.object({ event: z.literal("hq.hooks.lifecycle"), reference: z.uuid(), workspaceId: identity, state: z.enum(["succeeded", "partial", "failed", "indeterminate"]) }).strict(),
  z.object({ event: z.literal("hq.github.app.lifecycle"), correlationId: z.uuid(), state: z.enum(["rejected", "processed", "duplicate"]), code: z.string().regex(/^[a-z_]{1,80}$/).nullable(), elapsedMs: elapsed }).strict(),
  z.object({ event: z.literal("hq.github.app.reconciliation"), correlationId: z.uuid(), checked: z.number().int().nonnegative(), denied: z.number().int().nonnegative(), failed: z.number().int().nonnegative(), requests: z.number().int().nonnegative(), remaining: z.number().int().nonnegative(), incomplete: z.boolean(), retiredAttempts: z.number().int().nonnegative(), retiredDeliveries: z.number().int().nonnegative(), code: z.string().regex(/^[a-z_]{1,80}$/).nullable(), elapsedMs: elapsed }).strict(),
  z.object({
    event: z.literal("hq.github.app.authority"),
    correlationId: z.uuid(),
    workspaceId: identity,
    registrationId: identity,
    installationId: z.number().int().positive(),
    repositoryId: z.number().int().positive(),
    grantId: identity,
    freshness: z.enum(["bounded_read", "fresh_effect"]),
    state: z.enum(["verified", "denied", "limited", "conflict", "unavailable"]),
    generation: z.number().int().positive(),
    providerStage: githubAppProviderStageSchema.optional(),
    providerStatus: z.number().int().min(100).max(599).optional(),
    requests: z.number().int().nonnegative().max(GITHUB_APP_LIMITS.AUTHORITY_REQUESTS),
    code: z.string().regex(/^[a-z_]{1,80}$/).nullable(),
    elapsedMs: elapsed,
  }).strict(),
  z.object({
    event: z.literal("hq.github.app.manifest"),
    correlationId: z.uuid(),
    attemptId: identity.nullable(),
    state: z.enum(["complete", "indeterminate", "denied", "reauthentication_required"]),
    stage: manifestStageSchema,
    code: z.string().regex(/^[a-z_]{1,80}$/).optional(),
    providerStatus: z.number().int().min(100).max(599).optional(),
    elapsedMs: elapsed,
  }).strict(),
  z.object({ event: z.literal("hq.hooks.handoff"), reference: z.uuid(), workspaceId: identity, state: z.enum(["ready", "configured", "conflict", "expired", "unavailable"]), linked: z.boolean() }).strict(),
  z.object({ event: z.literal("hq.hooks.handoff.private"), reference: z.uuid(), workspaceId: identity, action: z.enum(["export", "reveal"]), state: z.literal("accepted"), elapsedMs: elapsed }).strict(),
  z
    .object({
      event: z.literal("hq.dependabot.inspected"),
      reference: z.uuid(),
      workspaceId: identity,
      sourceId: identity,
      repositoryId: identity,
      state: contextReadSchema.shape.state,
      reason: contextReadSchema.shape.reason,
      configuration: dependabotEvidenceSchema.shape.configuration,
      requests: dependabotEvidenceSchema.shape.requests,
      elapsedMs: elapsed,
    })
    .strict(),
  monitorTargetScanSchema
    .extend({
      event: z.literal("hq.monitoring.targets.limited"),
      workspaceId: identity,
      connectionId: identity,
      elapsedMs: elapsed,
    })
    .strict(),
  z
    .object({
      event: z.literal("hq.hooks.coverage.source"),
      runId: z.uuid(),
      workspaceId: identity,
      sourceId: identity,
      state: z.enum(["complete", "limited", "unavailable", "changed"]),
      stored: z.number().int().nonnegative(),
      inventoryLimitReason: z.enum(HOOK_INVENTORY_LIMIT_REASONS).nullable(),
      providerClockSkewMs: z.number().int().nonnegative().nullable(),
    })
    .strict(),
  z
    .object({
      event: z.literal("hq.hooks.coverage.completed"),
      runId: z.uuid(),
      processed: z.number().int().nonnegative(),
      stored: z.number().int().nonnegative(),
      requests: z.number().int().nonnegative(),
      limited: z.boolean(),
      failed: z.boolean(),
      elapsedMs: elapsed,
    })
    .strict(),
  z
    .object({
      event: z.literal("hq.hooks.setup"),
      action: z.enum(["apply", "reconcile"]),
      reference: z.uuid(),
      workspaceId: identity,
      repositoryId: identity,
      state: z.enum([
        "ready",
        "configured",
        "installing",
        "installed",
        "rejected",
        "indeterminate",
        "expired",
        "conflict",
        "unavailable",
      ]),
      linked: z.boolean(),
      reason: z
        .enum(["github_rejected", "github_unavailable", "github_limited"])
        .nullable(),
      elapsedMs: elapsed,
    })
    .strict(),
  z
    .object({
      event: z.enum(["hq.dependencies.operation","hq.dependabot.operation"]),
      action: z.enum(["submit", "reconcile"]),
      reference: z.uuid(),
      workspaceId: identity,
      repositoryId: identity,
      phase: dependencyOperationSchema.shape.phase,
      status: dependencyOperationSchema.shape.status,
      reason: dependencyOperationSchema.shape.reason,
      providerFailure: dependencyProviderDiagnosticSchema.optional(),
      requests: dependencyOperationSchema.shape.requests,
      elapsedMs: elapsed,
    })
    .strict(),
  z
    .object({
      event: z.literal("hq.dependencies.inspected"),
      reference: z.uuid(),
      workspaceId: identity,
      sourceId: identity,
      repositoryId: identity,
      state: contextReadSchema.shape.state,
      reason: contextReadSchema.shape.reason,
      requests: z.number().int().min(0).max(DEPENDENCIES_LIMITS.REQUESTS),
      upstreamRequests: z
        .number()
        .int()
        .min(0)
        .max(DEPENDENCIES_LIMITS.UPSTREAM_PACKAGES),
      elapsedMs: elapsed,
      outcome: z.enum(["passed", "failed", "untracked", "unavailable"]),
      upstreamIncomplete: z.boolean(),
    })
    .strict(),
  z
    .object({
      event: z.literal("hq.secrets.cleanup.interrupted"),
      expiredInputMayRemain: z.literal(true),
    })
    .strict(),
  z
    .object({
      event: z.literal("hq.push.interrupted"),
      pendingRetained: z.literal(true),
    })
    .strict(),
  z
    .object({
      event: z.literal("hq.request.failed"),
      reference: z.uuid(),
      operation: z.string().regex(/^[a-z_]{1,80}$/),
      status: z.number().int().min(400).max(599),
      classification: z.enum(["domain", "validation", "unexpected"]),
      elapsedMs: elapsed,
    })
    .strict(),
  context.extend({ event: z.literal("hq.github.repository.started") }).strict(),
  context
    .extend({
      event: z.literal("hq.github.repository.completed"),
      status: z.enum(["succeeded", "partial", "failed"]),
      receiptRecorded: z.boolean(),
      evidenceStored: z.boolean(),
      capacityLimited: z.boolean(),
      diagnostics: githubDiagnosticsSchema,
    })
    .strict(),
  z
    .object({
      event: z.literal("hq.github.batch.completed"),
      runId: z.uuid(),
      trigger: z.enum(["scheduled", "background"]),
      processed: z.number().int().nonnegative(),
      elapsedMs: elapsed,
      stopReason: z.enum([
        "drained",
        "item_limit",
        "time_limit",
        "claim_lost",
        "unexpected",
      ]),
      failed: z.boolean(),
    })
    .strict(),
]);
export type Diagnostic = z.infer<typeof diagnosticSchema>;

export function emitDiagnostic(event: Diagnostic) {
  try {
    const parsed = diagnosticSchema.safeParse(event);
    if (!parsed.success) return;
    const value = { schemaVersion: 1, ...parsed.data };
    if (
      (value.event === "hq.request.failed" && value.status >= 500) ||
      (value.event === "hq.github.batch.completed" && value.failed) ||
      (value.event === "hq.hooks.coverage.completed" && value.failed)
    )
      console.error(value);
    else if (
      value.event === "hq.hooks.audit" ||
      (value.event === "hq.hooks.handoff" && (value.state !== "configured" || !value.linked)) ||
      (value.event === "hq.hooks.setup" &&
        (value.state !== "installed" || !value.linked)) ||
      ((value.event === "hq.dependencies.operation" || value.event === "hq.dependabot.operation") &&
        value.status !== "succeeded") ||
      (value.event === "hq.dependencies.inspected" &&
        (value.state !== "observed" ||
          value.outcome === "failed" ||
          value.upstreamIncomplete)) ||
      value.event === "hq.push.interrupted" ||
      (value.event === "hq.github.app.manifest" && value.state !== "complete") ||
      (value.event === "hq.github.app.authority" && value.state !== "verified") ||
      (value.event === "hq.github.app.lifecycle" && value.state === "rejected") ||
      (value.event === "hq.github.app.reconciliation" && value.incomplete) ||
      value.event === "hq.secrets.cleanup.interrupted" ||
      value.event === "hq.request.failed" ||
      (value.event === "hq.monitoring.probe" && (value.state !== "succeeded" || value.outcome === "failure")) ||
      value.event === "hq.monitoring.targets.limited" ||
      (value.event === "hq.hooks.coverage.completed" && value.limited) ||
      (value.event === "hq.hooks.coverage.source" &&
        value.state !== "complete") ||
      (value.event === "hq.github.repository.completed" &&
        (value.status !== "succeeded" ||
          !value.receiptRecorded ||
          value.capacityLimited))
    )
      console.warn(value);
    else console.log(value);
  } catch {
    // Diagnostics never change operation acceptance or hide the original failure
  }
}
