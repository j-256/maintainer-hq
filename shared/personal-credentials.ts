import { z } from "zod";
import { CAPABILITY, idSchema, workspaceInput } from "./domain";

export const PERSONAL_CREDENTIAL_LIMITS = Object.freeze({
  WORKSPACES: 20,
  ACTIVE_PER_WORKSPACE: 50,
  HISTORY: 100,
});

export const PERSONAL_CREDENTIAL_SCOPES = [CAPABILITY.READ, CAPABILITY.EDIT] as const;

const workspaceIds = z.array(idSchema)
  .min(1)
  .max(PERSONAL_CREDENTIAL_LIMITS.WORKSPACES)
  .refine((ids) => new Set(ids).size === ids.length, "Use unique workspace IDs");

const personalCredentialWorkspaces = workspaceInput.extend({
  credentialId: idSchema,
  workspaceIds,
});

type CredentialWorkspaces = z.infer<typeof personalCredentialWorkspaces>;
const includesReviewWorkspace = (input: CredentialWorkspaces) =>
  input.workspaceIds.includes(input.workspaceId);
const reviewWorkspaceError = {
  message: "Include the review workspace in the selected grants",
  path: ["workspaceIds"],
};

export const personalCredentialPlanInput = personalCredentialWorkspaces.extend({
  name: z.string().trim().min(1).max(80),
  expiresInDays: z.union([z.literal(7), z.literal(30), z.literal(90)]).nullable(),
}).refine(includesReviewWorkspace, reviewWorkspaceError);

export const personalCredentialGrantPlanInput = personalCredentialWorkspaces
  .refine(includesReviewWorkspace, reviewWorkspaceError);

export const personalCredentialIssueInput = workspaceInput.extend({
  planId: idSchema,
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});

export const personalCredentialRevokeInput = workspaceInput.extend({
  credentialId: idSchema,
  allWorkspaces: z.boolean().optional(),
});
