import { z } from "zod";
import {
  CAPABILITY,
  idSchema,
  workspaceInput,
} from "./domain";

export const AUTOMATION_PROFILE = Object.freeze({
  REPORTER: "reporter",
  READER: "reader",
  GITHUB_SOURCE_SCHEDULE: "github-scheduling",
  CUSTOM: "custom",
} as const);
export const AUTOMATION_LIMITS = Object.freeze({
  ACTIVE_CREDENTIALS: 50,
  PENDING_PLANS: 25,
  HISTORY: 100,
  DAY_MS: 24 * 60 * 60 * 1000,
  REQUEST_TIMEOUT_MS: 15000,
});
export const AUTOMATION_DURATIONS = [7, 30, 90] as const;
export const AUTOMATION_DEFAULT_DURATION = 30;
export type AutomationProfile =
  (typeof AUTOMATION_PROFILE)[keyof typeof AUTOMATION_PROFILE];
export const AUTOMATION_SCOPE_OPTIONS = [
  CAPABILITY.READ,
  CAPABILITY.ACTIVITY,
  CAPABILITY.GOALS,
  CAPABILITY.GITHUB_SOURCE_SCHEDULE,
] as const;
export type AutomationScope = (typeof AUTOMATION_SCOPE_OPTIONS)[number];
export const AUTOMATION_SCOPES = {
  reporter: [CAPABILITY.ACTIVITY, CAPABILITY.GOALS],
  reader: [CAPABILITY.READ],
  [AUTOMATION_PROFILE.GITHUB_SOURCE_SCHEDULE]: [CAPABILITY.GITHUB_SOURCE_SCHEDULE],
} satisfies Record<
  Exclude<AutomationProfile, typeof AUTOMATION_PROFILE.CUSTOM>,
  readonly AutomationScope[]
>;

export function automationNeedsReporter(scopes: readonly AutomationScope[]) {
  return scopes.includes(CAPABILITY.ACTIVITY) || scopes.includes(CAPABILITY.GOALS);
}

export function resolveAutomationScopes(fields: {
  profile: AutomationProfile;
  scopes?: readonly AutomationScope[];
}): AutomationScope[] {
  return fields.profile === AUTOMATION_PROFILE.CUSTOM
    ? AUTOMATION_SCOPE_OPTIONS.filter((scope) => fields.scopes?.includes(scope))
    : [...AUTOMATION_SCOPES[fields.profile]];
}

export const automationPlanInput = workspaceInput
  .extend({
    credentialId: idSchema,
    name: z.string().trim().min(1).max(80),
    profile: z.enum(AUTOMATION_PROFILE),
    scopes: z.array(z.enum(AUTOMATION_SCOPE_OPTIONS))
      .min(1, "Select at least one permission")
      .max(AUTOMATION_SCOPE_OPTIONS.length)
      .refine((scopes) => new Set(scopes).size === scopes.length, "Select each permission once")
      .optional()
      .describe("Required for the custom profile. Presets supply their own scopes."),
    reporterId: idSchema.nullable()
      .describe("A stable Reporter ID for either reporting scope, or null otherwise."),
    expiresInDays: z.union([z.literal(7), z.literal(30), z.literal(90)]).nullable()
      .describe("Days from issuance. Null is available only for the Reader preset."),
  })
  .strict()
  .refine(
    (value) => (value.profile === AUTOMATION_PROFILE.CUSTOM) === (value.scopes !== undefined),
    {
      message: "Custom credentials require scopes. Presets supply their own scopes.",
      path: ["scopes"],
    },
  )
  .refine(
    (value) => automationNeedsReporter(resolveAutomationScopes(value)) === (value.reporterId !== null),
    {
      message: "Supply a stable Reporter ID for reporting permissions, or null without them",
      path: ["reporterId"],
    },
  )
  .refine(
    (value) =>
      value.expiresInDays !== null ||
      value.profile === AUTOMATION_PROFILE.READER,
    {
      message: "Only a Reader credential can have no expiry",
      path: ["expiresInDays"],
    },
  );
export const automationIssueInput = workspaceInput
  .extend({
    planId: idSchema,
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export const automationRevokeInput = workspaceInput
  .extend({ credentialId: idSchema })
  .strict();
export type AutomationPlanFields = z.infer<typeof automationPlanInput>;
export type AutomationPlan = Omit<AutomationPlanFields, "scopes"> & {
  planId: string;
  fingerprint: string;
  actor: string;
  workspaceName: string;
  scopes: readonly AutomationScope[];
  expiresAt: string;
};
export type AutomationCredential = {
  id: string;
  name: string;
  profile: AutomationProfile;
  scopes: readonly AutomationScope[];
  reporterId: string | null;
  owner: string;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
};
export type IssuedAutomationCredential = {
  credential: AutomationCredential;
  token: string;
};
