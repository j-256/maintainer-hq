import { z } from "zod";
import { idSchema, workspaceInput, type Expectations } from "./domain";
import { githubNodeId } from "./fleet-discovery";
import { HANDOFF_PROFILES } from "./hook-handoff";

export type HookProfile = (typeof HANDOFF_PROFILES)[number];
export const PROFILE_EVENTS = {
  activity: ["push", "workflow_run", "pull_request"],
  stars: ["star"],
  alerts: ["code_scanning_alert", "dependabot_alert", "secret_scanning_alert"],
} as const;
export const PROFILE_LABELS = { activity: "Activity", stars: "Stars", alerts: "Alerts" };
export function profileName(repository: string, profile: HookProfile) {
  return "github:" + repository + (profile === "activity" ? "" : ":" + profile);
}
export const AUDIT_LIMITS = Object.freeze({ PAGE: 4, LINKS: 25, HOOKS: 75, ROUTES: 100 });
const profile = z.enum(HANDOFF_PROFILES);
const numericId = z.number().int().positive().safe();
export const auditGuard = z.object({ repositoryId: numericId, nodeId: githubNodeId, profile }).strict();
export const hookAuditInput = workspaceInput.extend({
  connectionId: idSchema,
  repositoryId: idSchema.optional(),
  after: idSchema.nullable().optional(),
  profiles: z.array(profile).min(1).max(HANDOFF_PROFILES.length).refine(values => new Set(values).size === values.length).optional(),
}).strict().refine(value => !(value.repositoryId && value.after));

const route = z.object({
  name: z.string().min(1).max(160).regex(/^[^\u0000-\u001f\u007f]+$/),
  resourceId: z.uuid(),
  profile: profile.nullable(),
  compatible: z.boolean(),
  retired: z.boolean(),
  configured: z.boolean(),
  automatic: z.boolean(),
  destinations: z.number().int().min(0).max(100),
}).strict();
const hook = z.object({
  id: numericId, active: z.boolean(), valid: z.boolean(),
  target: z.enum(["matched", "retired", "alias", "invalid", "orphan"]),
  resourceId: z.uuid().nullable(),
  events: z.array(z.string().max(80).regex(/^(?:[a-z][a-z0-9_-]*|\*)$/)).max(100),
}).strict();
export const auditResultSchema = z.object({
  repository: z.string().max(240),
  repositoryId: numericId,
  nodeId: githubNodeId,
  authorityId: z.string().regex(/^[a-f0-9]{32}$/),
  revision: z.number().int().nonnegative(),
  mode: z.literal("active"),
  complete: z.boolean(),
  routes: z.array(route).max(AUDIT_LIMITS.ROUTES),
  items: z.array(hook).max(AUDIT_LIMITS.HOOKS),
  observedAt: z.iso.datetime(),
}).strict().refine(result => {
  const ids = new Set(result.routes.map(item => item.resourceId));
  return ids.size === result.routes.length && new Set(result.items.map(item => item.id)).size === result.items.length &&
    result.items.every(item => item.target === "orphan" || item.target === "invalid"
      ? item.resourceId === null : item.resourceId !== null && ids.has(item.resourceId));
});
type Report = z.infer<typeof auditResultSchema>;
export type AuditRepository = {
  id: string; fullName: string; revision: number; lifecycle: "active" | "archived";
  expectation: Expectations["hooks"]; linked: string[];
};
export const auditExclusion = z.enum(["outside_scope", "repository_unavailable"]);
export type AuditExclusion = z.infer<typeof auditExclusion>;
export function isAuditExclusion(value: string | null): value is AuditExclusion {
  return auditExclusion.options.some(reason => reason === value);
}
export type AuditFailure = AuditExclusion | "denied" | "limited" | "unavailable" | "unsupported" | "rate_limited";
export const FINDING_LABELS = {
  orphan: "Orphaned hook", invalid: "Invalid receiver", retired: "Retired route", alias: "Alias in use",
  disabled: "Disabled", mismatch: "Configuration mismatch", duplicate: "Duplicate", unlinked: "Missing HQ link",
  missing_route: "Missing route", missing_hook: "Missing GitHub hook", partial: "Partial coverage",
  missing: "No hooks", covered: "Covered", subset: "Selected profiles", denied: "Access denied",
  outside_scope: "Outside scope", repository_unavailable: "Repo unavailable",
  limited: "Incomplete", unavailable: "Unavailable", unsupported: "Provider update needed", rate_limited: "Rate limited",
};
export type Finding = keyof typeof FINDING_LABELS;
export type AuditRow = AuditRepository & {
  report: Report | null;
  findings: Finding[];
  installed: HookProfile[];
  absent: HookProfile[];
  failure: AuditFailure | null;
};
export type AuditPage = { items: AuditRow[]; nextCursor: string | null; connectionRevision: number; correlationId: string };

export function assessHooks(repo: AuditRepository, report: Report | null, failure: AuditFailure | null, expected?: HookProfile[]): AuditRow {
  const issues = new Set<Finding>();
  const installed: HookProfile[] = [];
  if (failure) issues.add(failure);
  if (report) {
    for (const item of report.items) {
      if (item.target !== "matched") issues.add(item.target);
      if (!item.active) issues.add("disabled");
      if (!item.valid) issues.add("mismatch");
    }
    for (const entry of report.routes) {
      const hooks = report.items.filter(item => item.resourceId === entry.resourceId);
      if (entry.retired && !hooks.length && !repo.linked.includes(entry.name)) continue;
      if (entry.retired) issues.add("retired");
      if (!entry.compatible) issues.add("mismatch");
      if (!entry.configured && !entry.retired) issues.add("disabled");
      if (!repo.linked.includes(entry.name) && !entry.retired) issues.add("unlinked");
      if (!failure && !hooks.length && !entry.retired) issues.add("missing_hook");
      if (hooks.length > 1 || report.routes.some(r => r.resourceId !== entry.resourceId && r.name === entry.name)) issues.add("duplicate");
      if (entry.profile && entry.compatible && hooks.some(h => h.target === "matched" && h.active && h.valid)) installed.push(entry.profile);
    }
    if (!failure && repo.linked.some(name => !report.routes.some(r => r.name === name))) issues.add("missing_route");
    if (!failure && !report.items.length && !report.routes.some(r => !r.retired)) issues.add("missing");
    if (!failure && expected && expected.some(p => !installed.includes(p)) && !issues.size) issues.add("partial");
    if (!issues.size) issues.add(!expected && installed.length > 0 && installed.length < HANDOFF_PROFILES.length ? "subset" : "covered");
  }
  return { ...repo, report, failure, findings: [...issues], installed,
    absent: !failure && report ? HANDOFF_PROFILES.filter(p => !report.routes.some(r => r.profile === p)) : [] };
}
