import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, FolderGit2 as Github } from "lucide-react";
import { CAPABILITY, type Snapshot } from "../shared/domain";
import { attentionHref } from "../shared/attention";
import {
  GITHUB_REFRESH_LIMITS,
  type GitHubCredentialReference,
  type GitHubSource,
} from "../shared/github";
import { isGitHubSource } from "../shared/github-coverage";
import {
  GITHUB_CAPABILITY,
  type GitHubAppGrant,
  type GitHubAppGrantReview,
} from "../shared/github-apps";
import {
  accountSelection,
  githubOwnerName,
  FLEET_DISCOVERY_LIMITS,
  type AccountScan,
  type AccountMode,
  type FleetSelection,
  type FleetReconciliationInput,
  type FleetReconciliationReview,
  type FleetReconciliationReceipt,
} from "../shared/fleet-discovery";
import { CLASSIFICATION_LABELS } from "../shared/presentation";
import { command } from "./lib/api";
import { fleetAttempt } from "./lib/fleet-attempt";
import { pendingReview } from "./lib/pending-review";
import { useDateTime } from "./date-time";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { GitHubAlertApp, collectionOnly } from "./github-alert-app";
import { useSecretClock } from "./secret-components";
import "./github-apps.css";
import "./github-onboarding.css";

const modes: Record<AccountMode, string> = {
  review: "Check daily and let me review changes",
  automatic: "Automatically enroll newly visible repositories",
  manual: "Only check when I ask",
};
const signal = () =>
  AbortSignal.timeout(FLEET_DISCOVERY_LIMITS.CLIENT_TIMEOUT_MS);
type Scan = { result: AccountScan; source: GitHubSource };
type Props = { snapshot: Snapshot };
type Action = (run: () => Promise<void>) => Promise<void>;

export default function AccountOnboarding({ snapshot }: Props) {
  const [params, setParams] = useSearchParams();
  const workspaceId = snapshot.workspace.id;
  const subject = snapshot.principal.subject;
  const home = attentionHref("/overview", workspaceId);
  const planId = params.get("accountReview");
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const cache = useQueryClient();
  const allowed =
    snapshot.capabilities.includes(CAPABILITY.ADMIN) &&
    snapshot.capabilities.includes(CAPABILITY.EDIT);
  const reviewKey = (id: string) => [
    "account-review",
    workspaceId,
    subject,
    id,
  ];
  const review = useQuery({
    queryKey: reviewKey(planId ?? ""),
    enabled: allowed && !!planId,
    retry: false,
    queryFn: () =>
      command<FleetReconciliationReview>(
        "fleet_reconciliation_review",
        { workspaceId, planId },
        signal(),
      ),
  });
  const receipt = review.data?.receipt;
  const uncertain =
    planId &&
    !receipt &&
    review.data?.state !== "stale" &&
    review.data?.state !== "expired" &&
    pendingReview("fleet", workspaceId, planId);
  useEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: "start" });
  }, [scan, planId, receipt?.planId]);
  useEffect(() => {
    if (!receipt) return;
    pendingReview("fleet", workspaceId, receipt.planId, false);
    for (const key of [
      "workspace",
      "fleet-sources",
      "github-accounts",
      "github-credentials",
    ])
      void cache.invalidateQueries({ queryKey: [key, workspaceId] });
  }, [receipt, workspaceId, cache]);
  const action: Action = async (run) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (reason) {
      setError(
        reason instanceof Error && reason.name !== "TimeoutError"
          ? reason.message
          : "The request was interrupted. Recover the saved review or retry with the same choices.",
      );
    } finally {
      setBusy(false);
    }
  };
  function route(id: string | null) {
    const next = new URLSearchParams(params);
    if (id) next.set("accountReview", id);
    else next.delete("accountReview");
    setParams(next, { replace: true });
  }
  function prepare(input: FleetReconciliationInput) {
    void action(async () => {
      fleetAttempt(workspaceId, subject, input.reviewId, input);
      try {
        const saved = await command<FleetReconciliationReview>(
          "fleet_reconciliation_plan",
          input,
          signal(),
        );
        cache.setQueryData(reviewKey(saved.planId), saved);
        fleetAttempt(workspaceId, subject, saved.planId, null);
        route(saved.planId);
      } catch (reason) {
        if (!(
          reason instanceof Error &&
          "status" in reason &&
          Number(reason.status) > 0
        ))
          route(input.reviewId);
        throw reason;
      }
    });
  }
  const attempt =
    planId && review.isError
      ? fleetAttempt(workspaceId, subject, planId)
      : null;
  const exact = review.data;
  return (
    <div className="account-import">
      <Link className="quiet-link" to={home}>
        <ArrowLeft size={15} aria-hidden /> Overview
      </Link>
      <h1 ref={heading} className="page-title" tabIndex={-1}>
        <Github size={24} aria-hidden />
        {receipt
          ? "Import complete"
          : planId
            ? "Review import"
            : scan
              ? "Choose repositories"
              : "Connect GitHub"}
      </h1>
      {!allowed ? (
        <p role="alert">
          A workspace owner with metadata editing access can connect GitHub and
          import repositories.
        </p>
      ) : planId ? (
        <>
          {review.isPending ? (
            <p role="status">Recovering your review...</p>
          ) : null}
          {review.error ? <p role="alert">{review.error.message}</p> : null}
          {exact && !exact.fields.account ? (
            <p role="alert">Open this saved review from Review enrollment.</p>
          ) : null}
          {uncertain ? (
            <p role="alert">
              An import may still be in progress. Recover its receipt or retry
              this same review.
            </p>
          ) : null}
          {exact?.fields.account ? (
            <Confirmation
              snapshot={snapshot}
              review={exact}
              busy={busy}
              apply={() =>
                void action(async () => {
                  pendingReview("fleet", workspaceId, planId, true);
                  try {
                    const result = await command<FleetReconciliationReceipt>(
                      "fleet_reconciliation_apply",
                      { workspaceId, planId, fingerprint: exact.fingerprint },
                      signal(),
                    );
                    cache.setQueryData(reviewKey(planId), {
                      ...exact,
                      receipt: result,
                      state: "applied",
                    });
                  } catch (reason) {
                    await review.refetch();
                    throw reason;
                  }
                })
              }
            />
          ) : null}
          {!receipt ? (
            <div className="account-actions">
              {attempt?.account ? (
                <Button disabled={busy} onClick={() => prepare(attempt)}>
                  Retry preparing review
                </Button>
              ) : null}
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void review.refetch()}
              >
                Recover review
              </Button>
              {!uncertain ? (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setError(null);
                    route(null);
                  }}
                >
                  {scan ? "Edit choices" : "Start over"}
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
      {allowed && !scan && !planId ? (
        <Connection
          snapshot={snapshot}
          onScan={setScan}
          busy={busy}
          action={action}
          setError={setError}
        />
      ) : null}
      {allowed && scan ? (
        <div hidden={!!planId}>
          <Selection
            snapshot={snapshot}
            scan={scan}
            busy={busy}
            prepare={prepare}
            back={() => {
              setError(null);
              setScan(null);
            }}
          />
        </div>
      ) : null}
      {busy ? (
        <p role="status">Checking GitHub and workspace access...</p>
      ) : null}
      {error && !receipt ? (
        <p className="source-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function repositoryCount(count: number) {
  return count === 1 ? "1 repository" : count + " repositories";
}

function credentialLabel(ref: GitHubCredentialReference) {
  if (ref.kind === "app") return "GitHub App grant: " + ref.name;
  if (ref.kind === "token") return "Token: " + ref.name;
  return ref.name;
}

function GrantScope({
  workspaceId,
  reference,
}: {
  workspaceId: string;
  reference: string;
}) {
  const now = useSecretClock();
  const grants = useQuery({
    queryKey: ["github-apps", workspaceId, "grants"],
    queryFn: ({ signal }) =>
      command<{ grants: GitHubAppGrant[] }>(
        "github_app_grant_list",
        { workspaceId },
        signal,
      ),
    retry: false,
    staleTime: 0,
  });
  if (grants.isPending) return <>Checking the workspace grant...</>;
  const grant = grants.data?.grants.find(
    (row) =>
      row.workspaceId === workspaceId &&
      row.credentialRef === reference &&
      row.state === "active" &&
      row.capabilities.includes(GITHUB_CAPABILITY.COLLECTION) &&
      (!row.expiresAt || Date.parse(row.expiresAt) > now),
  );
  if (grants.isError || !grant)
    return <>Check the repository scope under Manage GitHub access.</>;
  return (
    <>
      Discovery is limited to{" "}
      {grant.repositories.length === 1
        ? grant.repositories[0].fullName
        : repositoryCount(grant.repositories.length) +
          " in " +
          grant.account.login}
      .
    </>
  );
}

function Connection({
  snapshot,
  onScan,
  busy,
  action,
  setError,
}: Props & {
  onScan: (scan: Scan) => void;
  busy: boolean;
  action: Action;
  setError: (message: string | null) => void;
}) {
  const workspaceId = snapshot.workspace.id;
  const [params, setParams] = useSearchParams();
  const attempt = params.get("githubAppAttempt");
  const [login, setLogin] = useState(params.get("owner") ?? "");
  const owner = login.trim().toLowerCase();
  const valid = githubOwnerName.safeParse(owner).success;
  const [setupId] = useState(() => crypto.randomUUID());
  const [installing, setInstalling] = useState(Boolean(attempt));
  const [grant, setGrant] = useState<GitHubAppGrantReview | null>(null);
  const [choice, setChoice] = useState(
    attempt
      ? "app"
      : params.has("source")
        ? "source:" + params.get("source")
        : "",
  );
  const credentials = useQuery({
    queryKey: ["github-credentials", workspaceId],
    queryFn: ({ signal }) =>
      command<GitHubCredentialReference[]>(
        "github_credentials_list",
        { workspaceId },
        signal,
      ),
    retry: false,
  });
  const sources = snapshot.connections
    .filter(isGitHubSource)
    .filter(
      (row) =>
        (row.enabled || !row.repositoryIds.length) &&
        row.credentialConfigured &&
        row.github.configurationValid,
    );
  const references =
    credentials.data?.filter(
      (ref) =>
        ref.available !== false &&
        (!ref.capabilities ||
          ref.capabilities.includes(GITHUB_CAPABILITY.COLLECTION)),
    ) ?? [];
  const selected =
    choice ||
    (sources.length
      ? "source:" + sources[0].id
      : references.length
        ? "ref:" + references[0].id
        : "app");
  const existing = sources.find((row) => "source:" + row.id === selected);
  const credential = references.find((row) => "ref:" + row.id === selected);
  const access =
    credential ??
    references.find((ref) => ref.id === existing?.github.credentialRef);
  const shared =
    credential &&
    sources.find((row) => row.github.credentialRef === credential.id);
  const unavailable = !existing && !credential && selected !== "app";
  const cache = useQueryClient();
  const created = useRef(new Map<string, string>());
  async function discover(reference?: string) {
    let source = existing;
    if (reference) {
      const key = reference + "/" + owner;
      const sourceId = created.current.get(key) ?? crypto.randomUUID();
      created.current.set(key, sourceId);
      source = await command<GitHubSource>(
        "github_source_enroll",
        {
          workspaceId,
          sourceId,
          source: {
            name: "GitHub / " + owner,
            credentialRef: reference,
            repositoryIds: [],
            enabled: false,
            freshnessMinutes: GITHUB_REFRESH_LIMITS.DEFAULT_FRESHNESS_MINUTES,
            refreshIntervalMinutes:
              GITHUB_REFRESH_LIMITS.DEFAULT_INTERVAL_MINUTES,
          },
        },
        signal(),
      );
      setChoice("source:" + source.id);
      await cache.invalidateQueries({ queryKey: ["workspace", workspaceId] });
    }
    if (!source) throw new Error("Choose an available GitHub connection.");
    const result = await command<AccountScan>(
      "fleet_account_scan",
      {
        workspaceId,
        sourceId: source.id,
        sourceRevision: source.revision,
        owner,
      },
      signal(),
    );
    const next = new URLSearchParams(params);
    next.set("owner", owner);
    next.set("source", source.id);
    next.delete("githubAppAttempt");
    setParams(next, { replace: true });
    onScan({ source, result });
  }
  const auth = attentionHref("/settings/github", workspaceId, {
    view: "authentication",
  });
  return (
    <>
      <p>
        Choose how {snapshot.workspace.name} will read GitHub. Review the
        repositories before importing them.
      </p>
      <div className="account-fields">
        <label>
          GitHub username or organization
          <Input
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={login}
            disabled={busy}
            onChange={(event) => {
              setLogin(event.target.value);
              setInstalling(false);
              setGrant(null);
              setError(null);
            }}
            placeholder="Account name"
          />
        </label>
        <label>
          Connection
          <select
            aria-describedby="connection-details"
            disabled={busy}
            value={selected}
            onChange={(event) => {
              setChoice(event.target.value);
              setInstalling(false);
              setGrant(null);
              setError(null);
            }}
          >
            {unavailable ? (
              <option value={selected} disabled>
                {credentials.isPending
                  ? "Loading connections..."
                  : "Unavailable connection"}
              </option>
            ) : null}
            {sources.length ? (
              <optgroup label="Use an existing connection">
                {sources.map((row) => (
                  <option key={row.id} value={"source:" + row.id}>
                    {row.name}
                    {!row.enabled ? " (empty)" : ""}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {references.length ? (
              <optgroup label="Create a connection with saved access">
                {references.map((row) => (
                  <option key={row.id} value={"ref:" + row.id}>
                    {credentialLabel(row)}
                  </option>
                ))}
              </optgroup>
            ) : null}
            <optgroup label="Set up new access">
              <option value="app">Use an existing GitHub App or register one</option>
            </optgroup>
          </select>
        </label>
      </div>
      <div id="connection-details" role="status">
        {existing ? (
          <p>
            Reuse <strong>{existing.name}</strong>
            {existing.enabled
              ? " with " +
                repositoryCount(existing.repositoryIds.length) +
                " selected."
              : ". This connection is empty and disabled."}{" "}
            Discovery leaves this saved connection unchanged.
          </p>
        ) : credential ? (
          <p>
            {shared ? (
              <>Reuse the same access as <strong>{shared.name}</strong>. </>
            ) : null}
            Discovery saves a new, empty, disabled connection. Monitoring
            starts only after you approve the import.
          </p>
        ) : selected === "app" && !installing ? (
          <p>
            Even workspace owners need a separate deployment setup permit.
            HQ checks for it before sending you to GitHub.
          </p>
        ) : null}
        {access ? (
          <p>
            <strong>{credentialLabel(access)}</strong>
            <br />
            {access.kind === "app" ? (
              <GrantScope workspaceId={workspaceId} reference={access.id} />
            ) : access.kind === "token" ? (
              "You'll see only repositories this token can read for the account you enter."
            ) : null}
          </p>
        ) : null}
      </div>
      {login && !valid ? (
        <p role="alert">Enter the account name without a URL or @ sign.</p>
      ) : null}
      {credentials.error ? (
        <p role="alert">
          {credentials.error.message}{" "}
          <button
            className="quiet-link"
            onClick={() => void credentials.refetch()}
          >
            Retry connections
          </button>
        </p>
      ) : null}
      {unavailable && !credentials.isPending ? (
        <p role="alert">
          This connection is unavailable. Check its permissions or choose
          another.
        </p>
      ) : null}
      {existing || credential ? (
        <Button
          disabled={!valid || busy}
          onClick={() => void action(() => discover(credential?.id))}
        >
          Discover repositories
        </Button>
      ) : null}
      {selected === "app" && !installing ? (
        <Button
          disabled={!valid || busy || credentials.isPending}
          onClick={() => setInstalling(true)}
        >
          Continue with GitHub
        </Button>
      ) : null}
      {selected === "app" && installing && valid && !credentials.isPending ? (
        grant ? (
          <section>
            <h2>Review read-only access</h2>
            <p>
              Let {snapshot.workspace.name} collect evidence from{" "}
              {grant.repositories.length} repositories through installation{" "}
              {grant.installationId}. HQ will save an empty source and discover
              repositories after you accept.
            </p>
            <ul className="account-grant" tabIndex={0}>
              {grant.repositories.map((row) => (
                <li key={row.id}>
                  {row.fullName} {row.private ? "(private)" : "(public)"}
                </li>
              ))}
            </ul>
            <div className="account-actions">
              <Button
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    const result = await command<GitHubAppGrantReview>(
                      "github_app_grant_accept",
                      {
                        workspaceId,
                        planId: grant.id,
                        fingerprint: grant.fingerprint,
                      },
                    );
                    if (
                      !result.grant ||
                      result.grant.state !== "active" ||
                      result.grant.id !== grant.grantId ||
                      result.grant.workspaceId !== workspaceId ||
                      !collectionOnly(result.grant.capabilities) ||
                      result.grant.repositories.length !==
                        grant.repositories.length ||
                      !grant.repositories.every((row) =>
                        result.grant?.repositories.some(
                          (repo) =>
                            repo.id === row.id &&
                            repo.fullName === row.fullName,
                        ),
                      )
                    )
                      throw new Error(
                        "Check the accepted grant under Authentication before continuing.",
                      );
                    await credentials.refetch();
                    await discover(result.grant.credentialRef);
                  })
                }
              >
                Accept and discover repositories
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => setGrant(null)}
              >
                Cancel
              </Button>
            </div>
          </section>
        ) : (
          <GitHubAlertApp
            key={owner}
            workspaceId={workspaceId}
            owner={owner}
            setupId={setupId}
            names={null}
            busy={busy}
            action={action}
            onError={setError}
            attemptId={attempt}
            onRegistrationPrepared={(id) => {
              const next = new URLSearchParams(params);
              next.set("owner", owner);
              next.set("githubAppAttempt", id);
              setParams(next, { replace: true });
            }}
            rememberRegistration={(id) =>
              sessionStorage.setItem(
                "hq.account.registration." + workspaceId + "." + id,
                owner,
              )
            }
            onRetryGrants={() => {
              void credentials.refetch();
            }}
            onPrepared={(result) => {
              if (
                result.targetWorkspaceId !== workspaceId ||
                !collectionOnly(result.capabilities) ||
                result.repositories.some(
                  (row) => row.fullName.split("/")[0].toLowerCase() !== owner,
                )
              )
                throw new Error(
                  "The grant does not match this workspace and GitHub account.",
                );
              setGrant(result);
            }}
          />
        )
      ) : null}
      <p className="account-note">
        {selected === "app" && installing && !grant
          ? "App missing? Under Manage deployment Apps, choose Import existing App."
          : "Need a setup operator or an existing grant?"}{" "}
        <Link className="quiet-link" to={auth}>
          Manage GitHub access
        </Link>
      </p>
    </>
  );
}

type Choice = { selected: boolean; selection: FleetSelection };
function Selection({
  snapshot,
  scan,
  busy,
  prepare,
  back,
}: Props & {
  scan: Scan;
  busy: boolean;
  prepare: (input: FleetReconciliationInput) => void;
  back: () => void;
}) {
  const { result, source } = scan;
  const { owner, candidates, policyRevision, scanId } = result;
  const [mode, setMode] = useState(result.mode);
  const [choices, setChoices] = useState<Record<string, Choice>>(() =>
    Object.fromEntries(
      candidates.flatMap((row) => {
        const selection = accountSelection(row);
        return selection
          ? [[row.key, { selected: row.state === "new", selection }]]
          : [];
      }),
    ),
  );
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [project, setProject] = useState("");
  const [classification, setClassification] = useState("");
  const [monitor, setMonitor] = useState(true);
  const selected = Object.values(choices)
    .filter((c) => c.selected)
    .map((c) => c.selection);
  const fresh = candidates.filter((row) => row.state === "new");
  const missing = candidates.filter(
    (row) =>
      row.repository &&
      !row.repository.collected &&
      !row.provider?.archived &&
      choices[row.key],
  );
  const filtered = [
    ...fresh,
    ...candidates.filter((row) => row.state !== "new"),
  ].filter(
    (row) =>
      (filter === "all" ||
        row.state === filter ||
        (filter === "selected" && choices[row.key]?.selected)) &&
      row.provider?.fullName.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const projects = snapshot.projects;
  function assign(id: string) {
    const project = projects.find((item) => item.id === id);
    return project
      ? {
          projectId: project.id,
          projectRevision: project.revision,
          newProject: undefined,
        }
      : { projectId: null, projectRevision: null, newProject: true as const };
  }
  function update(key: string, patch: Partial<FleetSelection>, checked = true) {
    setChoices({
      ...choices,
      [key]: {
        selected: checked,
        selection: { ...choices[key].selection, ...patch },
      },
    });
  }
  function bulk(
    patch: (choice: Choice, row: (typeof candidates)[number]) => Choice,
    rows = fresh,
  ) {
    const next = { ...choices };
    for (const row of rows) next[row.key] = patch(next[row.key], row);
    setChoices(next);
  }
  const options = (
    <>
      <option value="">One new project per repository</option>
      {projects.map((item) => (
        <option key={item.id} value={item.id}>
          {item.name}
          {item.lifecycle === "archived" ? " (archived)" : ""}
        </option>
      ))}
    </>
  );
  const tracking = Object.entries(CLASSIFICATION_LABELS).map(
    ([value, label]) => (
      <option key={value} value={value}>
        {label}
      </option>
    ),
  );
  const newCount = selected.filter((item) => !item.repositoryId).length;
  const changed = candidates.filter((row) => row.state === "changed").length;
  const conflicts = candidates.filter((row) => !choices[row.key]).length;
  return (
    <>
      <h2>
        {owner} / {candidates.length} visible repositories
      </h2>
      <p>
        {fresh.length} new,{" "}
        {candidates.length - fresh.length - conflicts - changed} match HQ,{" "}
        {changed} changed, and {conflicts} conflicts.{" "}
        {result.grantLimited
          ? "Only repositories in this App grant are included."
          : "Private repositories require read access."}
      </p>
      {fresh.length ? (
        <p className="account-note">
          Each new repository gets a project. HQ monitors active repositories,
          puts forks on the watchlist, and keeps archives inactive.
        </p>
      ) : null}
      {result.absent.length ? (
        <p className="triage-warning">
          No longer visible through this connection. Check transfers and access
          before continuing. HQ keeps these records. {result.absent.join(", ")}
        </p>
      ) : null}
      {result.previousOwner && result.previousOwner !== owner ? (
        <p role="alert">
          Applying replaces daily checks for {result.previousOwner} on this
          source. Choose a new source to keep both accounts.
        </p>
      ) : null}
      {fresh.length ? (
        <details>
          <summary>Customize projects, tracking, and monitoring</summary>
          <fieldset disabled={busy}>
            <legend className="sr-only">Defaults for new repositories</legend>

            <div className="account-fields">
              <label>
                Projects
                <select
                  value={project}
                  onChange={(e) => {
                    setProject(e.target.value);
                    bulk((c) => ({
                      ...c,
                      selection: { ...c.selection, ...assign(e.target.value) },
                    }));
                  }}
                >
                  {options}
                </select>
              </label>
              <label>
                Tracking
                <select
                  value={classification}
                  onChange={(e) => {
                    const value = e.target
                      .value as FleetSelection["classification"];
                    setClassification(value ?? "");
                    bulk((c, row) => ({
                      ...c,
                      selection: {
                        ...c.selection,
                        classification:
                          value || accountSelection(row)!.classification,
                      },
                    }));
                  }}
                >
                  <option value="">Use HQ defaults</option>
                  {tracking}
                </select>
              </label>
            </div>
            <label className="account-check">
              <input
                type="checkbox"
                checked={monitor}
                onChange={(e) => {
                  setMonitor(e.target.checked);
                  bulk((c) => ({
                    ...c,
                    selection: {
                      ...c.selection,
                      collect:
                        c.selection.lifecycle === "active" && e.target.checked,
                    },
                  }));
                }}
              />
              Monitor new active repositories
            </label>
          </fieldset>
        </details>
      ) : null}
      {missing.length ? (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() =>
            bulk(
              (c) => ({
                selected: true,
                selection: { ...c.selection, collect: true },
              }),
              missing,
            )
          }
        >
          Monitor {missing.length} existing repositories
        </Button>
      ) : null}
      <div className="account-fields account-filters">
        <label>
          Find a repository
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>
          Show
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All</option>
            <option value="selected">Selected</option>
            <option value="new">New</option>
            <option value="unchanged">Matches HQ</option>
            <option value="changed">Changes</option>
            <option value="conflict">Conflicts</option>
          </select>
        </label>
      </div>
      {fresh.length ? (
        <label className="account-check">
          <input
            type="checkbox"
            disabled={busy}
            checked={fresh.every((row) => choices[row.key].selected)}
            onChange={(e) =>
              bulk((c) => ({ ...c, selected: e.target.checked }))
            }
          />
          Select all {fresh.length} new repositories across filters
        </label>
      ) : null}
      <a href="#account-mode" className="account-skip">
        Skip to import settings
      </a>
      <ul className="account-list" aria-label="Discovered repositories">
        {filtered.map((row) => {
          const choice = choices[row.key];
          const repo = row.provider!;
          const existing = row.repository;
          return (
            <li key={row.key}>
              <label className="account-check">
                <input
                  type="checkbox"
                  aria-label={"Include " + repo.fullName}
                  disabled={busy || !choice}
                  checked={!!choice?.selected}
                  onChange={(e) => update(row.key, {}, e.target.checked)}
                />
                <span>
                  <strong>{repo.fullName}</strong>{" "}
                  <small>
                    {repo.private ? "Private" : "Public"}
                    {repo.fork ? " / Fork" : ""}
                    {repo.archived ? " / Archived" : ""}
                  </small>
                  <small>
                    {!choice
                      ? "Identity conflict. Review enrollment separately."
                      : existing
                        ? row.state === "changed"
                          ? "Changed from " +
                            existing.fullName +
                            " (" +
                            existing.lifecycle +
                            ")"
                          : "Already in HQ"
                        : "New"}
                  </small>
                </span>
              </label>
              {choice ? (
                <div className="account-row-controls">
                  {existing ? (
                    <span>
                      {
                        projects.find(
                          (project) => project.id === existing.projectId,
                        )?.name
                      }{" "}
                      / {CLASSIFICATION_LABELS[existing.classification]}
                    </span>
                  ) : (
                    <>
                      <select
                        aria-label={"Project for " + repo.fullName}
                        disabled={busy}
                        value={choice.selection.projectId ?? ""}
                        onChange={(e) =>
                          update(row.key, assign(e.target.value))
                        }
                      >
                        {options}
                      </select>
                      <select
                        aria-label={"Tracking for " + repo.fullName}
                        disabled={busy}
                        value={choice.selection.classification ?? ""}
                        onChange={(e) =>
                          update(row.key, {
                            classification: e.target
                              .value as FleetSelection["classification"],
                          })
                        }
                      >
                        {tracking}
                      </select>
                    </>
                  )}
                  <label className="account-check">
                    <input
                      type="checkbox"
                      aria-label={"Monitor " + repo.fullName}
                      checked={choice.selection.collect}
                      disabled={busy || (!existing && repo.archived)}
                      onChange={(e) =>
                        update(row.key, { collect: e.target.checked })
                      }
                    />
                    Monitor
                  </label>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {!filtered.length ? (
        <p>
          {candidates.length
            ? "No repositories match this filter."
            : "No visible repositories. Check the account name and GitHub access."}
        </p>
      ) : null}
      <label className="account-mode">
        Future repositories
        <select
          id="account-mode"
          value={mode}
          disabled={busy}
          onChange={(e) => setMode(e.target.value as AccountMode)}
        >
          {Object.entries(modes).map(([value, text]) => (
            <option
              key={value}
              value={value}
              disabled={result.grantLimited && value === "automatic"}
            >
              {text}
            </option>
          ))}
        </select>
      </label>
      <p>
        {mode === "automatic"
          ? "Daily checks add newly visible repositories using HQ defaults and one new project each. Skipped repositories stay excluded. Existing records require review."
          : "Existing settings stay in place unless you select changes."}{" "}
        {result.grantLimited
          ? "This App grant covers a fixed list. New repositories need an updated grant and another review."
          : ""}
      </p>
      <div className="account-actions">
        <Button
          disabled={busy}
          onClick={() =>
            prepare({
              workspaceId: snapshot.workspace.id,
              reviewId: crypto.randomUUID(),
              sourceId: source.id,
              sourceRevision: source.revision,
              account: { owner, policyRevision, scanId, mode },
              selections: selected,
            })
          }
        >
          Prepare review
        </Button>
        <span role="status">
          {newCount} to add / {selected.length - newCount} existing selected
        </span>
        <Button variant="ghost" disabled={busy} onClick={back}>
          Change connection
        </Button>
      </div>
    </>
  );
}

function Confirmation({
  snapshot,
  review,
  busy,
  apply,
}: Props & {
  review: FleetReconciliationReview;
  busy: boolean;
  apply: () => void;
}) {
  const dates = useDateTime();
  const { source, receipt, changes, projects = [], fields } = review;
  const account = fields.account!;
  const workspaceId = snapshot.workspace.id;
  const allProjects = [...projects, ...snapshot.projects];
  const settings = attentionHref("/settings/github", workspaceId, {
    view: "connections",
    source: source.id,
  });
  const [refreshId] = useState(() => crypto.randomUUID());
  const [refresh, setRefresh] = useState("");
  if (receipt)
    return (
      <>
        <h2>
          {account.owner} / {receipt.createdRepositoryIds.length} repositories
          added
        </h2>
        <p>
          {projects.length} projects created. {source.afterCount} repositories
          in {source.name} collection at import.{" "}
          {source.afterCount
            ? "Findings appear as GitHub evidence arrives."
            : "No monitoring enabled."}
        </p>
        <div className="account-actions">
          <Button asChild>
            <Link to={attentionHref("/overview", workspaceId)}>
              Open Overview
            </Link>
          </Button>
          {source.afterCount &&
          snapshot.capabilities.includes(CAPABILITY.OPERATE) ? (
            <Button
              variant="outline"
              disabled={
                refresh === "Starting..." || refresh === "Refresh requested"
              }
              onClick={async () => {
                setRefresh("Starting...");
                try {
                  await command(
                    "github_refresh",
                    {
                      workspaceId,
                      sourceId: source.id,
                      revision: receipt.sourceRevision,
                      refreshId,
                    },
                    signal(),
                  );
                  setRefresh("Refresh requested");
                } catch (error) {
                  setRefresh(
                    error instanceof Error
                      ? error.message
                      : "Check refresh history before retrying.",
                  );
                }
              }}
            >
              Refresh evidence now
            </Button>
          ) : null}
          <Link className="quiet-link" to={settings}>
            View collection progress
          </Link>
        </div>
        {refresh ? <p role="status">{refresh}</p> : null}
      </>
    );
  return (
    <>
      <h2>
        {review.workspaceName} / {account.owner}
      </h2>
      <p>
        Add {changes.filter((c) => !c.before).length} repositories and create{" "}
        {projects.length} projects. {source.name} will monitor{" "}
        {source.afterCount} repositories, previously {source.beforeCount}.
        Changes to collection scope cancel pending refreshes and schedule new
        checks.
      </p>
      <p>
        <strong>{modes[account.mode]}.</strong>{" "}
        {account.mode === "automatic"
          ? "Future imports create a project per repository, monitor active repositories, watch forks, and keep archives inactive."
          : null}{" "}
        GitHub settings stay unchanged.
      </p>
      <p className="account-note">
        New records require CI and security evidence. HQ preserves existing
        projects, tracking, and expectations.
      </p>
      {changes.length ? (
        <ul className="account-list" aria-label="Import review" tabIndex={0}>
          {changes.map((c) => (
            <li key={c.repositoryId}>
              <span>
                <strong>
                  {c.before && c.before.fullName !== c.after.fullName
                    ? c.before.fullName + " to "
                    : null}
                  {c.after.fullName}
                </strong>
                <small>
                  {c.before ? "Existing" : "Add"} /{" "}
                  {c.before && c.before.lifecycle !== c.after.lifecycle
                    ? c.before.lifecycle + " to "
                    : null}
                  {c.after.lifecycle} / {c.githubId}
                </small>
              </span>
              <span>
                {allProjects.find((p) => p.id === c.after.projectId)?.name ??
                  c.after.projectId}
                {projects.some((p) => p.id === c.after.projectId)
                  ? " (new)"
                  : ""}{" "}
                / {CLASSIFICATION_LABELS[c.after.classification]} /{" "}
                {c.collectedAfter
                  ? c.collectedBefore
                    ? "Keep monitoring"
                    : "Start monitoring"
                  : c.collectedBefore
                    ? "Stop monitoring"
                    : "Outside collection"}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p>Only the account check settings will be saved.</p>
      )}
      {review.state === "ready" ? (
        <div className="account-actions">
          <Button disabled={busy} onClick={apply}>
            Apply reviewed changes
          </Button>
          <span>Expires {dates.dateTime(review.expiresAt)}</span>
        </div>
      ) : (
        <p role="alert">
          This review is {review.state}. Return to discovery and prepare a fresh
          review.
        </p>
      )}
    </>
  );
}
