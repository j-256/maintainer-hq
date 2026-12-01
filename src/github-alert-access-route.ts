import { idSchema } from "../shared/domain";
import { GITHUB_COVERAGE_LIMITS } from "../shared/github-coverage";

export const ALERT_REPOSITORY = "alertRepository";
export const ALERT_SETUP = "alertSetup";
export const ALERT_ATTEMPT = "alertAttempt";
export const ALERT_SOURCE = "alertSource";
export const ALERT_REFRESH = "alertRefresh";

export function alertRepositoryIds(params: URLSearchParams) {
  const ids = params.getAll(ALERT_REPOSITORY);
  return ids.length > 0 &&
    ids.length <= GITHUB_COVERAGE_LIMITS.REPOSITORIES &&
    new Set(ids).size === ids.length &&
    ids.every((id) => idSchema.safeParse(id).success)
    ? ids
    : null;
}

const registrationKey = (workspaceId: string, attemptId: string) =>
  "hq.github-alert-registration." + workspaceId + "." + attemptId;

export function rememberAlertRegistration(
  workspaceId: string,
  attemptId: string,
  params: URLSearchParams,
) {
  const resume = new URLSearchParams(params);
  resume.set(ALERT_ATTEMPT, attemptId);
  window.sessionStorage.setItem(
    registrationKey(workspaceId, attemptId),
    resume.toString(),
  );
}

export function alertRegistrationReturn(
  workspaceId: string,
  attemptId: string | null,
) {
  if (!attemptId || !idSchema.safeParse(attemptId).success) return null;
  try {
    const params = new URLSearchParams(
      window.sessionStorage.getItem(registrationKey(workspaceId, attemptId)) ??
        "",
    );
    return params.get("workspace") === workspaceId &&
      params.get(ALERT_ATTEMPT) === attemptId &&
      alertRepositoryIds(params) &&
      idSchema.safeParse(params.get(ALERT_SETUP)).success
      ? "/settings/github?" + params.toString()
      : null;
  } catch {
    return null;
  }
}
