import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CAPABILITY, type Repository, type Snapshot } from "../shared/domain";
import {
  type GitHubAppGrant,
  type GitHubAppGrantReview,
} from "../shared/github-apps";
import {
  GITHUB_REFRESH_LIMITS,
  type GitHubCredentialReference,
  type GitHubSource,
} from "../shared/github";
import {
  githubCoverageRepositories,
  isGitHubSource,
} from "../shared/github-coverage";
import { Button } from "./components/ui/button";
import { command } from "./lib/api";
import { GitHubCoverageRefresh } from "./github-coverage-refresh";
import { GitHubAlertApp, collectionOnly } from "./github-alert-app";
import { GitHubAlertResults } from "./github-alert-results";
import { useSecretClock } from "./secret-components";
import { SOURCE_REQUEST_TIMEOUT_MS } from "./source-editor";
import "./github-apps.css";

type GrantPage = {
  grants: GitHubAppGrant[];
  offers: GitHubAppGrantReview[];
  limited: boolean;
};

const sameScope = (one: string[], other: string[]) =>
  one.length === other.length &&
  new Set(one).size === one.length &&
  one.every((name) => other.includes(name));

export function GitHubAlertAccess({
  snapshot,
  repositories,
  setupId,
  attemptId,
  refreshId,
  refreshSourceId,
  onRegistrationPrepared,
  rememberRegistration,
  onRefresh,
  onRestart,
  onClose,
}: {
  snapshot: Snapshot;
  repositories: Repository[];
  setupId: string;
  attemptId: string | null;
  refreshId: string | null;
  refreshSourceId: string | null;
  onRegistrationPrepared: (attemptId: string) => void;
  rememberRegistration: (attemptId: string) => void;
  onRefresh: (sourceId: string, refreshId: string) => void;
  onRestart: () => void;
  onClose: () => void;
}) {
  const workspaceId = snapshot.workspace.id;
  const names = repositories.map((repo) => repo.fullName.toLowerCase());
  const now = useSecretClock();
  const repositoryIds = repositories.map((repo) => repo.id);
  const owner = names[0]?.split("/")[0];
  const singleAccount =
    Boolean(owner) && names.every((name) => name.split("/")[0] === owner);
  const canAdmin = snapshot.capabilities.includes(CAPABILITY.ADMIN);
  const canOperate = snapshot.capabilities.includes(CAPABILITY.OPERATE);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const client = useQueryClient();
  const [ignoredReviews, setIgnoredReviews] = useState<string[]>([]);
  const [preferredGrantId, setPreferredGrantId] = useState<string | null>(null);
  const [prepared, setPrepared] = useState<GitHubAppGrantReview | null>(null);
  const [saved, setSaved] = useState<GitHubSource | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const grants = useQuery({
    queryKey: ["github-apps", workspaceId, "grants"],
    enabled: canAdmin && singleAccount,
    queryFn: ({ signal }) =>
      command<GrantPage>("github_app_grant_list", { workspaceId }, signal),
    retry: false,
    staleTime: 0,
  });
  function exactGrant(grant: GitHubAppGrant) {
    return (
      grant.workspaceId === workspaceId &&
      grant.state === "active" &&
      (!grant.expiresAt || Date.parse(grant.expiresAt) > now) &&
      collectionOnly(grant.capabilities) &&
      sameScope(
        grant.repositories.map((repo) => repo.fullName.toLowerCase()),
        names,
      )
    );
  }
  const canConfigure = canAdmin && singleAccount;
  const grantCandidates = canConfigure
    ? (grants.data?.grants.filter(exactGrant) ?? [])
    : [];
  const credentials = useQuery({
    queryKey: ["github-credentials", workspaceId],
    enabled: grantCandidates.length > 0,
    queryFn: ({ signal }) =>
      command<GitHubCredentialReference[]>(
        "github_credentials_list",
        { workspaceId },
        signal,
      ),
    retry: false,
    staleTime: 0,
  });
  const exactGrants = grantCandidates.filter((item) =>
    credentials.data?.some(
      (credential) =>
        credential.id === item.credentialRef &&
        credential.kind === "app" &&
        credential.available === true,
    ),
  );
  const checkingCredentials =
    grantCandidates.length > 0 && !credentials.isSuccess;
  const githubSources = snapshot.connections.filter(isGitHubSource);
  const setupConnection = githubSources.find((source) => source.id === setupId);
  const receiptConnection = githubSources.find(
    (source) =>
      source.id === refreshSourceId &&
      source.enabled &&
      source.credentialConfigured &&
      source.github.configurationValid &&
      sameScope(source.repositoryIds, repositoryIds),
  );

  const grant =
    exactGrants.find(
      (item) =>
        item.credentialRef === (setupConnection ?? saved)?.github.credentialRef,
    ) ??
    exactGrants.find(
      (item) => item.credentialRef === receiptConnection?.github.credentialRef,
    ) ??
    exactGrants.find((item) => item.id === preferredGrantId) ??
    exactGrants.find((item) =>
      githubSources.some(
        (source) =>
          source.github.credentialRef === item.credentialRef &&
          source.enabled &&
          source.credentialConfigured &&
          source.github.configurationValid &&
          sameScope(source.repositoryIds, repositoryIds),
      ),
    ) ??
    exactGrants[0];
  function exactReview(offer: GitHubAppGrantReview) {
    return (
      offer.targetWorkspaceId === workspaceId &&
      offer.kind === "offer" &&
      offer.state === "offered" &&
      !ignoredReviews.includes(offer.id) &&
      Date.parse(offer.expiresAt) > now &&
      collectionOnly(offer.capabilities) &&
      sameScope(
        offer.repositories.map((repo) => repo.fullName.toLowerCase()),
        names,
      )
    );
  }
  const review = canConfigure
    ? ((prepared && exactReview(prepared) ? prepared : null) ??
      grants.data?.offers.find(
        (offer) => offer.grantId === setupId && exactReview(offer),
      ) ??
      grants.data?.offers.find(exactReview))
    : undefined;
  const grantIdOccupied = grants.data?.grants.some(
    (item) => item.id === setupId,
  );
  const needsSetup =
    canConfigure &&
    !checkingCredentials &&
    !grant &&
    !review &&
    grants.isSuccess;
  function exactSource(source: GitHubSource) {
    return (
      Boolean(grant) &&
      source.enabled &&
      source.credentialConfigured &&
      source.github.configurationValid &&
      source.github.credentialRef === grant?.credentialRef &&
      sameScope(source.repositoryIds, repositoryIds)
    );
  }
  const sources = githubSources.filter(exactSource);
  const connection =
    sources.find((source) => source.id === refreshSourceId) ??
    sources.find((source) => source.id === setupId) ??
    (saved &&
    exactSource(saved) &&
    !snapshot.connections.some((source) => source.id === saved.id)
      ? saved
      : null) ??
    sources[0];
  const coverageSource =
    connection &&
    githubCoverageRepositories(
      repositories.slice(0, 1),
      [connection],
      [],
      Date.now(),
    )[0]?.sources[0];

  const activeRefreshId = connection?.github.activeRefreshId;
  const latestRefreshId = connection?.github.lastRefreshId;
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const connectionHeading = useRef<HTMLHeadingElement>(null);
  const verifyHeading = useRef<HTMLHeadingElement>(null);
  const nextHeading = useRef<"grant" | "connection" | "verify" | null>(null);
  useEffect(() => {
    const target =
      nextHeading.current === "grant" && review
        ? reviewHeading.current
        : nextHeading.current === "connection" && grant
          ? (connectionHeading.current ?? verifyHeading.current)
          : nextHeading.current === "verify" && connection
            ? verifyHeading.current
            : null;
    if (target) {
      nextHeading.current = null;
      target.focus();
    }
  }, [review, grant, connection]);

  async function action(run: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The request failed. Check the saved state before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="github-app-settings github-alert-access"
      aria-labelledby="alert-setup-heading"
    >
      <div className="source-card-heading">
        <h2 id="alert-setup-heading" tabIndex={-1} ref={heading}>
          Set up alert access
        </h2>
        <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
          Back to coverage
        </Button>
      </div>
      <ul className="github-alert-selection" aria-label="Selected repositories">
        {repositories.map((repo) => (
          <li key={repo.id}>{repo.fullName}</li>
        ))}
      </ul>
      <p>
        HQ needs read access to Dependabot, code scanning, and secret scanning
        alerts. The evidence collection profile also reads repository and CI
        data.
      </p>
      {!canAdmin ? (
        <p role="alert">Ask a workspace owner to set up alert access.</p>
      ) : !singleAccount ? (
        <p role="alert">
          Select active repositories from one GitHub account at a time.
        </p>
      ) : grants.isPending ? (
        <p role="status">Checking workspace grants...</p>
      ) : null}
      {grants.error ? (
        <p role="alert">
          {grants.error.message}{" "}
          <Button variant="outline" onClick={() => void grants.refetch()}>
            Retry grants
          </Button>
        </p>
      ) : null}
      {checkingCredentials && credentials.isPending ? (
        <p role="status">Checking App grant availability...</p>
      ) : null}
      {checkingCredentials && credentials.error ? (
        <p role="alert">
          {credentials.error.message}{" "}
          <Button variant="outline" onClick={() => void credentials.refetch()}>
            Retry App access
          </Button>
        </p>
      ) : null}
      {needsSetup && grantIdOccupied ? (
        <div>
          <p role="alert">
            This setup's workspace grant is no longer available.
          </p>
          <Button variant="outline" onClick={onRestart}>
            Start a new setup for these repositories
          </Button>
        </div>
      ) : null}
      {needsSetup && owner && !grantIdOccupied ? (
        <GitHubAlertApp
          workspaceId={workspaceId}
          setupId={setupId}
          owner={owner}
          names={names}
          attemptId={attemptId}
          busy={busy}
          action={action}
          onError={setError}
          onRegistrationPrepared={onRegistrationPrepared}
          rememberRegistration={rememberRegistration}
          onRetryGrants={() => void grants.refetch()}
          onPrepared={(result) => {
            if (!exactReview(result))
              throw new Error(
                "The grant review no longer matches the selected repositories.",
              );
            nextHeading.current = "grant";
            setPrepared(result);
          }}
        />
      ) : null}
      {!grant && review ? (
        <section
          className="github-app-form"
          aria-label="Workspace grant review"
        >
          <h3 ref={reviewHeading} tabIndex={-1}>
            Review workspace grant
          </h3>
          <p>
            Allow {snapshot.workspace.name} to collect read-only GitHub evidence
            for the repositories listed above through GitHub installation{" "}
            {review.installationId}.
          </p>
          <Button
            disabled={busy}
            onClick={() =>
              void action(async () => {
                const result = await command<GitHubAppGrantReview>(
                  "github_app_grant_accept",
                  {
                    workspaceId,
                    planId: review.id,
                    fingerprint: review.fingerprint,
                  },
                );
                if (!result.grant || !exactGrant(result.grant))
                  throw new Error(
                    "HQ could not verify an active grant for the selected repositories.",
                  );
                setPreferredGrantId(result.grant.id);
                nextHeading.current = "connection";
                await grants.refetch({ throwOnError: true });
                await client.invalidateQueries({
                  queryKey: ["github-credentials", workspaceId],
                });
                setPrepared(null);
              })
            }
          >
            Accept workspace grant
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setIgnoredReviews((current) => [...current, review.id]);
              setPrepared(null);
              setError(null);
            }}
          >
            Review a different grant
          </Button>
        </section>
      ) : null}
      {grant && !connection && setupConnection ? (
        <div>
          <p role="alert">
            This setup's connection is disabled or its settings have changed.
          </p>
          <Button variant="outline" onClick={onRestart}>
            Start a new setup for these repositories
          </Button>
        </div>
      ) : null}
      {grant && !connection && !setupConnection ? (
        <section className="github-app-form" aria-label="Connection review">
          <h3 ref={connectionHeading} tabIndex={-1}>
            Review connection
          </h3>
          <p>
            Collect evidence for the selected repositories with {grant.appName}.
            Collection runs every{" "}
            {GITHUB_REFRESH_LIMITS.DEFAULT_INTERVAL_MINUTES} minutes.
          </p>
          <Button
            disabled={busy}
            onClick={() =>
              void action(async () => {
                const source = await command<GitHubSource>(
                  "github_source_enroll",
                  {
                    workspaceId,
                    sourceId: setupId,
                    source: {
                      name: "GitHub alert access - " + grant.account.login,
                      enabled: true,
                      repositoryIds,
                      credentialRef: grant.credentialRef,
                      refreshIntervalMinutes:
                        GITHUB_REFRESH_LIMITS.DEFAULT_INTERVAL_MINUTES,
                      freshnessMinutes:
                        GITHUB_REFRESH_LIMITS.DEFAULT_FRESHNESS_MINUTES,
                    },
                  },
                  AbortSignal.timeout(SOURCE_REQUEST_TIMEOUT_MS),
                );
                if (!exactSource(source))
                  throw new Error(
                    "The saved connection no longer matches this setup.",
                  );
                nextHeading.current = "verify";
                setSaved(source);
                void client.invalidateQueries({
                  queryKey: ["workspace", workspaceId],
                });
              })
            }
          >
            Save connection
          </Button>
        </section>
      ) : null}
      {coverageSource && connection ? (
        <section className="github-app-form" aria-label="Verify alert access">
          <h3 ref={verifyHeading} tabIndex={-1}>
            Verify alert access
          </h3>
          <p>Read the selected repositories with {connection.name}.</p>
          <GitHubCoverageRefresh
            key={connection.id}
            workspaceId={workspaceId}
            source={coverageSource}
            canOperate={canOperate}
            onQueued={(id) => onRefresh(connection.id, id)}
          />
          {activeRefreshId && activeRefreshId !== refreshId ? (
            <Button
              variant="outline"
              onClick={() => onRefresh(connection.id, activeRefreshId)}
            >
              View active refresh
            </Button>
          ) : !activeRefreshId &&
            latestRefreshId &&
            latestRefreshId !== refreshId ? (
            <Button
              variant="outline"
              onClick={() => onRefresh(connection.id, latestRefreshId)}
            >
              View latest refresh
            </Button>
          ) : null}
          {refreshId && connection.id !== refreshSourceId ? (
            <p role="alert">
              The connection for the previous refresh changed or is unavailable.
              Start or open a refresh for this connection.
            </p>
          ) : null}
          {refreshId && connection.id === refreshSourceId ? (
            <GitHubAlertResults
              key={connection.id + ":" + refreshId}
              workspaceId={workspaceId}
              source={connection}
              refreshId={refreshId}
              repositories={repositories}
            />
          ) : null}
        </section>
      ) : null}
      {error ? (
        <p role="alert" className="source-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
