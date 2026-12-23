import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { idSchema } from "../shared/domain";
import {
  githubAppPermissions,
  GITHUB_CAPABILITY,
  type GitHubAppGrantReview,
  type GitHubAppManifestAttempt,
  type GitHubAppMetadata,
  type GitHubAppRepositoryPage,
} from "../shared/github-apps";
import type { GitHubInstallationPage } from "../worker/github-app-client";
import { Button } from "./components/ui/button";
import { command, RequestError } from "./lib/api";
import { GitHubAppRegistrationEditor } from "./github-app-editor";
import { SOURCE_REQUEST_TIMEOUT_MS } from "./source-editor";

const COLLECTION = GITHUB_CAPABILITY.COLLECTION;

const INVENTORY_PAGES = 5;
type RegistrationPage = {
  registrations: GitHubAppMetadata[];
  limited: boolean;
};

export function collectionOnly(capabilities: readonly string[]) {
  return capabilities.length === 1 && capabilities[0] === COLLECTION;
}

async function findInstallation(
  workspaceId: string,
  registrationId: string,
  owner: string,
  repositoryNames: string[] | null,
  signal: AbortSignal,
) {
  let cursor: string | null = null;
  for (let page = 0; page < INVENTORY_PAGES; page++) {
    const list: GitHubInstallationPage = await command<GitHubInstallationPage>(
      "github_app_installations_list",
      {
        workspaceId,
        registrationId,
        ...(cursor ? { cursor } : {}),
      },
      signal,
    );
    const installation = list.items.find(
      (item) => item.account.login.toLowerCase() === owner,
    );
    if (installation) {
      const managementUrl =
        (installation.account.type === "Organization"
          ? "https://github.com/organizations/" +
            encodeURIComponent(installation.account.login)
          : "https://github.com") +
        "/settings/installations/" +
        installation.id;
      const result = {
        registrationId,
        installationId: installation.id,
        hasWrites: Object.values(installation.permissions).some((level) => level !== "read"),
        managementUrl,
      };
      if (installation.suspendedAt)
        return {
          ...result,
          error:
            "This installation is suspended. Restore access on GitHub and check again.",
        };
      if (repositoryNames && installation.repositorySelection !== "selected")
        return {
          ...result,
          error:
            "This installation covers all repositories. Use a separate App installed only on the repositories listed above.",
        };
      if (repositoryNames && result.hasWrites)
        return {
          ...result,
          error:
            "This installation has write permissions. Choose a read-only evidence collection App.",
        };
      if (
        Object.entries(githubAppPermissions([COLLECTION])).some(
          ([permission, level]) =>
            installation.permissions[permission] !== level &&
            !(level === "read" && installation.permissions[permission] === "write"),
        )
      )
        return {
          ...result,
          error:
            "Approve the App's evidence collection permissions on GitHub, then check again.",
        };
      const inventory = await command<GitHubAppRepositoryPage>(
        "github_app_repositories_list",
        { workspaceId, registrationId, installationId: installation.id },
        signal,
      );
      if (
        inventory.nextCursor ||
        inventory.limited ||
        (repositoryNames &&
          inventory.items.length !== repositoryNames.length) ||
        inventory.items.some(
          (repository) => repository.ownerId !== installation.account.id,
        )
      )
        return {
          ...result,
          error: !repositoryNames
            ? "HQ needs one complete installation page for this account. Choose up to 100 repositories on GitHub and check again."
            : "The GitHub installation must include exactly the repositories listed above. Adjust it on GitHub or use a separate App.",
        };
      if (!repositoryNames) {
        if (!inventory.items.length)
          return {
            ...result,
            error: "Choose at least one repository on GitHub and check again.",
          };
        return {
          ...result,
          repositoryIds: inventory.items.map((item) => item.id),
        };
      }
      const byName = new Map(
        inventory.items.map((repository) => [
          repository.fullName.toLowerCase(),
          repository.id,
        ]),
      );
      const repositoryIds = repositoryNames.flatMap((name) => {
        const id = byName.get(name);
        return id === undefined ? [] : [id];
      });
      if (repositoryIds.length !== repositoryNames.length)
        return {
          ...result,
          error:
            "The GitHub installation is missing a selected repository. Adjust it on GitHub and check again.",
        };
      return { ...result, repositoryIds };
    }
    cursor = list.nextCursor;
    if (!cursor) break;
  }
  throw new Error(
    "HQ could not find an installation for this GitHub account. Install the App on GitHub and check again.",
  );
}

export function GitHubAlertApp({
  workspaceId,
  setupId,
  owner,
  names,
  attemptId,
  busy,
  action,
  onError,
  onRegistrationPrepared,
  rememberRegistration,
  onPrepared,
  onRetryGrants,
}: {
  workspaceId: string;
  setupId: string;
  owner: string;
  names: string[] | null;
  attemptId: string | null;
  busy: boolean;
  action: (run: () => Promise<void>) => Promise<void>;
  onError: (error: string | null) => void;
  onRegistrationPrepared: (id: string) => void;
  rememberRegistration: (id: string) => void;
  onPrepared: (review: GitHubAppGrantReview) => void;
  onRetryGrants: () => void;
}) {
  const [registrationEditor, setRegistrationEditor] = useState(false);
  const [newAttempt, setNewAttempt] = useState<GitHubAppManifestAttempt | null>(
    null,
  );
  const [selectedApp, setSelectedApp] = useState("");
  const [installation, setInstallation] = useState<Awaited<
    ReturnType<typeof findInstallation>
  > | null>(null);
  const apps = useQuery({
    queryKey: ["github-apps", workspaceId, "administration"],
    queryFn: ({ signal }) =>
      command<RegistrationPage>(
        "github_apps_list",
        { workspaceId, scope: "administration" },
        signal,
      ),
    retry: false,
    staleTime: 0,
  });
  const attempt = useQuery({
    queryKey: ["github-apps", workspaceId, "attempt", attemptId],
    enabled: idSchema.safeParse(attemptId).success,
    queryFn: ({ signal }) =>
      command<GitHubAppManifestAttempt>(
        "github_app_manifest_get",
        { workspaceId, attemptId },
        signal,
      ),
    retry: false,
  });
  const registration = attempt.data ?? newAttempt;
  const eligible = (app: GitHubAppMetadata) =>
    app.state === "active" &&
    (names ? collectionOnly(app.capabilities) : app.capabilities.includes(COLLECTION));
  const candidates = (apps.data?.registrations ?? []).filter(eligible);
  if (
    registration?.registration &&
    registration.state === "complete" &&
    eligible(registration.registration) &&
    !candidates.some((app) => app.id === registration.registration!.id)
  )
    candidates.unshift(registration.registration);
  const app =
    candidates.find(
      (item) => item.id === (selectedApp || registration?.registrationId),
    ) ?? candidates[0];
  const selectedInstallation =
    installation?.registrationId === app?.id ? installation : null;
  return (
    <>
      {apps.isPending ? (
        <p role="status">Checking deployment setup access...</p>
      ) : null}
      {apps.error ? (
        <>
          {apps.error instanceof RequestError &&
          apps.error.code === "forbidden" ? (
            <>
              <p role="alert">
                A deployment setup operator is needed to continue.
              </p>
              <p>
                HQ could not verify a deployment setup permit for your account
                in this workspace. Even workspace owners need a separate
                permit to manage GitHub Apps. It can be temporary or permanent.
              </p>
              <p>
                Ask your deployment operator to enable setup for your account
                or offer a collection grant for{" "}
                {names ? "the selected repositories" : owner} under Authentication.
                Then check access again.
              </p>
            </>
          ) : (
            <p role="alert">{apps.error.message}</p>
          )}
          <Button
            variant="outline"
            onClick={() => {
              onRetryGrants();
              void apps.refetch();
            }}
          >
            Check access again
          </Button>
        </>
      ) : null}
      {apps.isSuccess ? (
        <section className="github-app-form" aria-label="GitHub installation">
          <h3>{names ? "Install on GitHub" : "Choose a GitHub App"}</h3>
          {names ? (
            <p>
              Choose {owner} on GitHub, select only the repositories listed
              above, and review the read permissions before installing.
            </p>
          ) : (
            <p>
              If the App is already installed on {owner}, choose Check GitHub
              installation. Otherwise, install it on GitHub and review its
              permissions before choosing repositories.
            </p>
          )}
          {app ? (
            <>
              <label className="form-field">
                Evidence collection App
                <select
                  className="github-app-select"
                  value={app.id}
                  disabled={busy}
                  onChange={(event) => {
                    setSelectedApp(event.target.value);
                    setInstallation(null);
                    onError(null);
                  }}
                >
                  {candidates.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {collectionOnly(item.capabilities) ? "" : " (additional permissions)"}
                    </option>
                  ))}
                </select>
              </label>
              {!collectionOnly(app.capabilities) || selectedInstallation?.hasWrites ? (
                <p>
                  This App may have write access on GitHub. The new workspace
                  grant allows read-only collection. Other grants stay unchanged.
                </p>
              ) : null}
              <div className="github-app-actions">
                <a
                  className="quiet-link"
                  target="_blank"
                  rel="noreferrer"
                  href={
                    selectedInstallation?.managementUrl ??
                    ("https://github.com/apps/" +
                      encodeURIComponent(app.slug) +
                      "/installations/new")
                  }
                >
                  {selectedInstallation ? "Manage installation on GitHub" : "Install on GitHub"}
                </a>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void action(async () => {
                      setInstallation(null);
                      setInstallation(
                        await findInstallation(
                          workspaceId,
                          app.id,
                          owner,
                          names,
                          AbortSignal.timeout(SOURCE_REQUEST_TIMEOUT_MS),
                        ),
                      );
                    })
                  }
                >
                  Check GitHub installation
                </Button>
              </div>
            </>
          ) : (
            <p>
              No active {names ? "collection-only" : "collection"} App is available.
            </p>
          )}
          {selectedInstallation && "error" in selectedInstallation ? (
            <p role="alert">{selectedInstallation.error}</p>
          ) : null}
          {selectedInstallation && "repositoryIds" in selectedInstallation ? (
            <div className="github-app-actions">
              <p>
                {names
                  ? "GitHub installation access verified for the selected repositories."
                  : "HQ found " + selectedInstallation.repositoryIds.length +
                    (selectedInstallation.repositoryIds.length === 1 ? " repository" : " repositories") +
                    " on " + owner + ". If any are missing, manage the installation on GitHub and check again."}
              </p>
              <Button
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    const result = await command<GitHubAppGrantReview>(
                      "github_app_grant_plan",
                      {
                        workspaceId,
                        targetWorkspaceId: workspaceId,
                        registrationId: selectedInstallation.registrationId,
                        installationId: selectedInstallation.installationId,
                        repositoryIds: selectedInstallation.repositoryIds,
                        grantId: setupId,
                        revision: 0,
                        capabilities: [COLLECTION],
                      },
                    );
                    onPrepared(result);
                  })
                }
              >
                Review workspace grant
              </Button>
            </div>
          ) : null}
          {attempt.error ? (
            <p role="alert">
              {attempt.error.message}{" "}
              <Button variant="outline" onClick={() => void attempt.refetch()}>
                Retry registration status
              </Button>
            </p>
          ) : null}
          {registration?.state === "pending" ? (
            <a
              className="quiet-link"
              href={registration.browserUrl}
              onClick={(event) => {
                try {
                  rememberRegistration(registration.id);
                } catch {
                  event.preventDefault();
                  onError(
                    "This browser could not preserve setup across GitHub registration. Allow session storage and try again.",
                  );
                }
              }}
            >
              Continue to GitHub registration
            </a>
          ) : null}
          {registration &&
          !["pending", "complete"].includes(registration.state) ? (
            <p role="alert">
              Registration status is {registration.state.replaceAll("_", " ")}.
              Inspect the attempt under Authentication before creating another
              App.
            </p>
          ) : null}
          {!registrationEditor &&
          (!registration || registration.state === "expired") ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setRegistrationEditor(true)}
            >
              Register a collection App
            </Button>
          ) : null}
          {registrationEditor ? (
            <GitHubAppRegistrationEditor
              workspaceId={workspaceId}
              mode="guided"
              collectionAccount={owner}
              onClose={() => setRegistrationEditor(false)}
              onPrepared={(value) => {
                setNewAttempt(value);
                onRegistrationPrepared(value.id);
                setSelectedApp("");
                setInstallation(null);
              }}
              onReview={() => undefined}
            />
          ) : null}
        </section>
      ) : null}
    </>
  );
}
