import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  Check,
  CircleHelp,
  Clock3,
  FolderGit2 as Github,
  Link2,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  CAPABILITY,
  idSchema,
  type Repository,
  type Snapshot,
} from "../shared/domain";
import {
  GITHUB_REFRESH_LIMITS,
  githubRefreshActive,
  githubScheduleNotice,
  type GitHubSource,
  type GitHubSourceDeletion,
  type GitHubRefresh,
} from "../shared/github";
import {
  ALERT_ATTEMPT,
  ALERT_REFRESH,
  ALERT_REPOSITORY,
  ALERT_SETUP,
  ALERT_SOURCE,
  alertRepositoryIds,
  rememberAlertRegistration,
} from "./github-alert-access-route";
import { GITHUB_CHECK_LABELS } from "../shared/github-evidence";
import { GITHUB_STOP_LABELS } from "../shared/github-diagnostics";
import {
  GITHUB_CHANGE_LABELS,
  GITHUB_OUTCOME_LABELS,
  githubCollectionOutcome,
} from "../shared/github-refresh-summary";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Badge } from "./components/ui/badge";
import { Disclosure } from "@/components/ui/disclosure";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "./components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "./components/ui/alert-dialog";
import { command, RequestError } from "./lib/api";
import { COORDINATED_QUERY_OPTIONS } from "./lib/workspace-query-refresh";
import { GitHubEditor } from "./github-editor";
import { GitHubEvidenceList } from "./github-evidence";
import { useSourceTime } from "./date-time";
import { GitHubCoverageView } from "./github-coverage";
import {
  githubCoverageHref,
  githubCoverageRepositories,
  githubCoverageSatisfied,
} from "../shared/github-coverage";
import { SOURCE_REQUEST_TIMEOUT_MS } from "./source-editor";
import "./sources.css";
import "./github.css";

const GitHubAlertAccess = lazy(() =>
  import("./github-alert-access").then(({ GitHubAlertAccess }) => ({
    default: GitHubAlertAccess,
  })),
);
const GitHubApps = lazy(() =>
  import("./github-apps").then((module) => ({ default: module.GitHubApps })),
);

const RECEIPT_JUMP_LIMIT = 5;
const receiptNeedsAttention = (
  item: Parameters<typeof githubCollectionOutcome>[0],
) =>
  ["failure", "coverage_gap", "cancelled"].includes(
    githubCollectionOutcome(item),
  );

function evidenceLabel(source: GitHubSource, snapshot: Snapshot) {
  if (!source.enabled) return "Collection disabled";
  if (!source.credentialConfigured || !source.github.configurationValid)
    return "Not configured";
  const rows = githubCoverageRepositories(
    snapshot.repositories.filter((repository) =>
      source.repositoryIds.includes(repository.id),
    ),
    [source],
    snapshot.observations,
    Date.now(),
  );
  if (!rows.length || rows.every((row) => row.state === "awaiting"))
    return "Awaiting first refresh";
  if (rows.every((row) => row.state === "stale")) return "Evidence stale";
  if (
    rows.length !== source.repositoryIds.length ||
    rows.some((row) => !githubCoverageSatisfied(row.state))
  )
    return "Incomplete evidence";
  return rows.some((row) => row.state === "requirements_met")
    ? "Required checks read"
    : "Evidence current";
}

function GitHubSourceCard({
  source,
  snapshot,
  edit,
  onDeleted,
  inspect,
}: {
  source: GitHubSource;
  snapshot: Snapshot;
  edit: () => void;
  onDeleted: () => void;
  inspect: (id?: string, returnFocus?: HTMLElement | null) => void;
}) {
  const displaySourceTime = useSourceTime();
  const [pending, setPending] = useState<"refresh" | "review" | null>(null);
  const busy = pending !== null;
  const [error, setError] = useState<string | null>(null);
  const request = useRef<{ id: string; revision: number } | null>(null);
  const [review, setReview] = useState<GitHubSourceDeletion | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const historyButton = useRef<HTMLButtonElement>(null);
  const client = useQueryClient();
  const canOperate = snapshot.capabilities.includes(CAPABILITY.OPERATE);
  const canAdmin = snapshot.capabilities.includes(CAPABILITY.ADMIN);
  const cooldown =
    source.github.retryAt && Date.parse(source.github.retryAt) > Date.now();
  const scheduleNotice = githubScheduleNotice(
    source,
    Date.parse(snapshot.generatedAt),
  );
  const tooSoon =
    source.lastAttemptAt &&
    Date.now() - Date.parse(source.lastAttemptAt) <
      GITHUB_REFRESH_LIMITS.MANUAL_INTERVAL_MS;
  const workspaceId = snapshot.workspace.id;
  async function reviewDeletion() {
    setPending("review");
    setError(null);
    setDeleteError(null);
    try {
      setReview(await command<GitHubSourceDeletion>(
        "github_source_delete_plan",
        { workspaceId, sourceId: source.id, revision: source.revision },
        AbortSignal.timeout(SOURCE_REQUEST_TIMEOUT_MS),
      ));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not review deletion.");
      void client.invalidateQueries({ queryKey: ["workspace", workspaceId] });
    } finally {
      setPending(null);
    }
  }

  async function deleteConnection() {
    if (!review || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await command("github_source_delete_apply",
        { workspaceId, planId: review.planId, fingerprint: review.fingerprint },
        AbortSignal.timeout(SOURCE_REQUEST_TIMEOUT_MS),
      );
      setReview(null);
      onDeleted();
      for (const key of ["github-refresh", "github-refreshes"])
        client.removeQueries({ queryKey: [key, workspaceId, source.id] });
      for (const key of ["workspace", "fleet-sources", "github-accounts", "github-coverage"])
        void client.invalidateQueries({ queryKey: [key, workspaceId] });
    } catch (error) {
      if (error instanceof RequestError && error.status === 409) {
        setReview(null);
        setError(error.message);
        void client.invalidateQueries({ queryKey: ["workspace", workspaceId] });
      } else {
        setDeleteError(error instanceof RequestError && error.status
          ? error.message
          : "Deletion could not be confirmed. Retry with this same review to check the result.");
      }
    } finally {
      setDeleting(false);
    }
  }

  async function refresh() {
    if (busy) return;
    setPending("refresh");
    setError(null);
    if (!request.current || request.current.revision !== source.revision)
      request.current = { id: crypto.randomUUID(), revision: source.revision };
    try {
      const result = await command<GitHubRefresh>(
        "github_refresh",
        {
          workspaceId: snapshot.workspace.id,
          sourceId: source.id,
          revision: request.current.revision,
          refreshId: request.current.id,
        },
        AbortSignal.timeout(SOURCE_REQUEST_TIMEOUT_MS),
      );
      request.current = null;
      inspect(result.id, historyButton.current);
    } catch (error) {
      if (error instanceof RequestError) {
        request.current = null;
        setError(error.message);
      } else
        setError(
          "The response was interrupted. A refresh may already be queued. Retry will reuse the same request ID.",
        );
    } finally {
      setPending(null);
      void client.invalidateQueries({
        queryKey: ["workspace", snapshot.workspace.id],
      });
      void client.invalidateQueries({
        queryKey: ["github-refreshes", snapshot.workspace.id, source.id],
      });
    }
  }
  return (
    <article className="source-card" aria-label={source.name}>
      <div className="source-card-heading">
        <div>
          <Github size={19} />
          <h2>{source.name}</h2>
        </div>
        <Badge variant="outline">{evidenceLabel(source, snapshot)}</Badge>
      </div>
      <Disclosure
        className="source-scope-summary"
        title="Repositories in scope"
        meta={source.repositoryIds.length}
        icon={Github}
      >
        <div className="source-scope-links">
          {source.repositoryIds.map((id) => {
            const repository = snapshot.repositories.find(
              (item) => item.id === id,
            );
            return repository ? (
              <Link
                key={id}
                to={
                  "/repositories/" + id + "?workspace=" + snapshot.workspace.id
                }
              >
                {repository.fullName}
              </Link>
            ) : null;
          })}
        </div>
      </Disclosure>
      <Disclosure title="Refresh details" icon={Clock3}>
        <dl className="source-metadata github-metadata">
          <div>
            <dt>Refresh policy</dt>
            <dd>Every {source.github.refreshIntervalMinutes} minutes</dd>
          </div>
          <div>
            <dt>Stale after</dt>
            <dd>{source.freshnessMinutes} minutes</dd>
          </div>
          <div>
            <dt>Last attempted</dt>
            <dd>{displaySourceTime(source.lastAttemptAt)}</dd>
          </div>
          <div>
            <dt>Last complete collection</dt>
            <dd>{displaySourceTime(source.lastSuccessAt)}</dd>
          </div>
          <div>
            <dt>Next scheduled eligibility</dt>
            <dd>
              {source.enabled && source.credentialConfigured
                ? displaySourceTime(source.github.nextRefreshAt)
                : "Not configured or disabled"}
            </dd>
          </div>
          <div>
            <dt>Latest refresh</dt>
            <dd>{source.github.lastRefreshStatus ?? "Not started"}</dd>
          </div>
          <div>
            <dt>Source ID</dt>
            <dd>{source.id}</dd>
          </div>
        </dl>
      </Disclosure>
      {!source.credentialConfigured ? (
        <p className="permission-notice">
          No GitHub credential is available for this workspace. An owner can
          choose one in connection settings.
        </p>
      ) : null}
      {!source.github.configurationValid ? (
        <p className="permission-notice">
          An owner must repair this connection's refresh settings.
        </p>
      ) : null}
      {cooldown ? (
        <p className="permission-notice">
          GitHub requested a cooldown until{" "}
          {displaySourceTime(source.github.retryAt)}. Unread repositories remain
          queued.
        </p>
      ) : null}
      {source.lastError ? (
        <p className="permission-notice">{source.lastError}</p>
      ) : null}
      {scheduleNotice ? (
        <p className="permission-notice">{scheduleNotice}</p>
      ) : null}
      {error ? (
        <p role="alert" className="source-error">
          {error}
        </p>
      ) : null}
      {!canOperate ? (
        <p className="permission-notice">
          Read-only access. Owners and operators can refresh or cancel
          collection.
        </p>
      ) : tooSoon && !source.github.activeRefreshId && !cooldown ? (
        <p className="field-help">
          Manual refresh is available once per minute. Scheduled collection
          continues independently.
        </p>
      ) : null}
      <div className="source-card-footer github-connection-actions">
        {canAdmin ? (
          <Button ref={deleteButton} variant="destructive" size="sm"
            disabled={busy || deleting} onClick={() => void reviewDeletion()}>
            {pending === "review" ? "Reviewing..." : "Delete connection"}
          </Button>
        ) : null}
        <div>
          <Button size="sm" variant="outline" asChild>
            <Link
              to={githubCoverageHref(
                snapshot.workspace.id,
                undefined,
                source.id,
              )}
            >
              View coverage
            </Link>
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!canAdmin}
            onClick={edit}
          >
            Edit connection
          </Button>
          <Button
            ref={historyButton}
            size="sm"
            variant="outline"
            onClick={() => inspect()}
          >
            Refresh history
          </Button>
          <Button
            size="sm"
            disabled={
              busy ||
              !canOperate ||
              !source.enabled ||
              !source.credentialConfigured ||
              !source.github.configurationValid ||
              Boolean(
                source.github.activeRefreshId ||
                cooldown ||
                (tooSoon && !request.current),
              )
            }
            onClick={() => void refresh()}
          >
            <RefreshCw size={14} />
            {pending === "refresh"
              ? "Queuing..."
              : source.github.activeRefreshId
                ? "Refresh active"
                : "Refresh GitHub"}
          </Button>
        </div>
      </div>
      {review ? (
        <AlertDialog open onOpenChange={(open) => {
          if (!open && !deleting) setReview(null);
        }}>
          <AlertDialogContent
            className="github-delete-review"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (!deleting) deleteButton.current?.focus();
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {review.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                This permanently removes the {review.enabled ? "enabled" : "disabled"} connection
                from {snapshot.workspace.name}, stops collection, and deletes
                its evidence and refresh history. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <p>Connection ID <code>{review.sourceId}</code></p>
            {review.account ? (
              <p>HQ also removes account checks for {review.account.owner} ({review.account.mode}).</p>
            ) : null}
            {review.repositories.length ? (
              <details>
                <summary>Repositories on this connection ({review.repositories.length})</summary>
                <ul>{review.repositories.map((name) => <li key={name}>{name}</li>)}</ul>
              </details>
            ) : <p>No repositories selected.</p>}
            <p>
              Projects, repositories, activity, saved credentials, and App grants
              stay in HQ. Nothing changes on GitHub.
            </p>
            {deleteError ? <p role="alert" className="source-error">{deleteError}</p> : null}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
              <Button variant="destructive" disabled={deleting}
                onClick={() => void deleteConnection()}>
                {deleting ? "Deleting..." : "Delete permanently"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </article>
  );
}

export function GitHubRefreshDialog({
  source,
  snapshot,
  initialId,
  onClose,
  returnFocus,
  onSelect,
}: {
  source: Pick<GitHubSource, "id" | "name"> &
    Partial<Pick<GitHubSource, "github">>;
  snapshot: Snapshot;
  initialId?: string;
  onClose: () => void;
  returnFocus: HTMLElement | null;
  onSelect?: (id: string) => void;
}) {
  const displaySourceTime = useSourceTime();
  const workspaceId = snapshot.workspace.id;
  const [selected, setSelected] = useState(
    initialId ?? source.github?.activeRefreshId ?? undefined,
  );
  const [confirm, setConfirm] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultScope, setResultScope] = useState<
    "all" | "changed" | "attention" | null
  >(null);
  const [repositorySearch, setRepositorySearch] = useState("");
  const [jump, setJump] = useState<string | null>(null);
  const resultPrefix = useId();
  const client = useQueryClient();
  const history = useQuery({
    ...COORDINATED_QUERY_OPTIONS,
    queryKey: ["github-refreshes", workspaceId, source.id],
    staleTime: 0,
    retry: false,
    queryFn: ({ signal }) =>
      command<GitHubRefresh[]>(
        "github_refreshes_list",
        { workspaceId, sourceId: source.id },
        signal,
      ),
  });
  const firstId = history.data?.[0]?.id;
  useEffect(() => {
    if (firstId) setSelected((previous) => previous ?? firstId);
  }, [firstId]);
  const refreshId = onSelect ? (initialId ?? selected) : selected;
  const result = useQuery({
    ...COORDINATED_QUERY_OPTIONS,
    queryKey: ["github-refresh", workspaceId, source.id, refreshId],
    enabled: Boolean(refreshId),
    retry: false,
    queryFn: ({ signal }) =>
      command<GitHubRefresh>(
        "github_refresh_get",
        { workspaceId, sourceId: source.id, refreshId },
        signal,
      ),
  });
  const active = result.data && githubRefreshActive(result.data.status);
  const items = result.data?.items ?? [];
  const changedItems = items.filter((item) => item.changes?.length);
  const attentionItems = items.filter(receiptNeedsAttention);
  const scope =
    resultScope ??
    (attentionItems.length
      ? "attention"
      : changedItems.length
        ? "changed"
        : "all");
  const visibleItems = items.filter(
    (item) =>
      item.fullName
        .toLowerCase()
        .includes(repositorySearch.trim().toLowerCase()) &&
      (scope === "all" ||
        (scope === "changed"
          ? Boolean(item.changes?.length)
          : receiptNeedsAttention(item))),
  );
  const jumps = [
    ...new Map(
      [...changedItems, ...attentionItems].map((item) => [
        item.repositoryId,
        item,
      ]),
    ).values(),
  ].slice(0, RECEIPT_JUMP_LIMIT);
  useEffect(() => {
    setResultScope(null);
    setRepositorySearch("");
    setJump(null);
  }, [refreshId]);
  useEffect(() => {
    if (!jump) return;
    const target = document.getElementById(resultPrefix + jump);
    target?.focus();
    target?.scrollIntoView({ block: "nearest" });
    setJump(null);
  }, [jump, resultPrefix]);
  const receipts = history.data ?? [];
  const outsideHistory =
    refreshId && !receipts.some((receipt) => receipt.id === refreshId);
  async function cancel() {
    if (!refreshId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await command(
        "github_refresh_cancel",
        { workspaceId, sourceId: source.id, refreshId },
        AbortSignal.timeout(SOURCE_REQUEST_TIMEOUT_MS),
      );
      setConfirm(false);
      void result.refetch();
      void history.refetch();
      void client.invalidateQueries({ queryKey: ["workspace", workspaceId] });
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Cancellation could not be confirmed. Inspect the refresh before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open && !busy) onClose();
        }}
      >
        <DialogContent
          className="source-dialog github-history-dialog"
          showCloseButton={false}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = returnFocus?.isConnected
              ? returnFocus
              : document.getElementById("github-sources-heading");
            target?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle className="dialog-heading">
              <RefreshCw size={20} aria-hidden="true" />
              GitHub refresh history
            </DialogTitle>
            <DialogDescription>
              {source.name}. Inspect collection results and retries.
            </DialogDescription>
          </DialogHeader>
          <div className="source-form-scroll">
            {history.isError ? (
              <p role="alert" className="source-error">
                {history.error.message}{" "}
                <Button
                  variant="outline"
                  onClick={() => void history.refetch()}
                >
                  Retry history
                </Button>
              </p>
            ) : null}
            {history.isPending ? (
              <p role="status">Loading refresh history...</p>
            ) : history.data?.length === 0 && !refreshId ? (
              <div className="source-empty">
                <Github size={24} />
                <h3>No refreshes yet</h3>
                <p>
                  Choose a server-side credential, then refresh to collect
                  evidence.
                </p>
              </div>
            ) : null}
            {receipts.length || outsideHistory ? (
              <div className="form-field">
                <label htmlFor="github-refresh-selection">
                  Refresh receipt
                </label>
                <Select
                  value={refreshId}
                  onValueChange={(id) => {
                    if (onSelect) onSelect(id);
                    else setSelected(id);
                  }}
                  disabled={busy}
                >
                  <SelectTrigger id="github-refresh-selection">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {outsideHistory ? (
                      <SelectItem value={refreshId}>
                        {result.data
                          ? displaySourceTime(result.data.createdAt) +
                            ": " +
                            result.data.status
                          : result.isError
                            ? "Unavailable receipt"
                            : "Opening selected receipt..."}
                      </SelectItem>
                    ) : null}
                    {receipts.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {displaySourceTime(item.createdAt)}: {item.status} (
                        {item.trigger})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="field-help">
                  History is bounded. The latest receipt is retained; older
                  completed receipts expire after{" "}
                  {GITHUB_REFRESH_LIMITS.RETENTION_DAYS} days.
                </p>
              </div>
            ) : null}
            {result.isError ? (
              <p role="alert" className="source-error">
                {result.error instanceof RequestError &&
                result.error.status === 404
                  ? "This refresh receipt is no longer available. It may have expired or its connection may have been removed. The Activity entry is retained."
                  : result.error.message}{" "}
                <Button variant="outline" onClick={() => void result.refetch()}>
                  Retry receipt
                </Button>
              </p>
            ) : null}
            {refreshId && result.isPending ? (
              <p role="status">Loading repository results...</p>
            ) : null}
            {result.data ? (
              <>
                <div className="github-refresh-summary" role="status">
                  <Badge variant="outline">{result.data.status}</Badge>
                  <strong>
                    {result.data.finished} / {result.data.total} repositories
                    finished
                  </strong>
                  <p>{result.data.summary}</p>
                  {jumps.length ? (
                    <div
                      className="github-result-jumps"
                      aria-label="Changed or attention results"
                    >
                      {jumps.map((item) => (
                        <Button
                          key={item.repositoryId}
                          variant="outline"
                          aria-label={"Show result for " + item.fullName}
                          onClick={() => {
                            setResultScope("all");
                            setRepositorySearch("");
                            setJump(item.repositoryId);
                          }}
                        >
                          {item.fullName}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <p className="field-help">
                  Requested by {result.data.actor}. Scope revision{" "}
                  {result.data.sourceRevision}.{" "}
                  {active
                    ? "Closing this view does not cancel the refresh. Queued work is resumed by the hosted collector."
                    : "A successful collection can still contain failed CI or security findings."}
                </p>
                <div className="github-refresh-reference">
                  <label htmlFor="github-refresh-reference">
                    Refresh reference
                  </label>
                  <input
                    id="github-refresh-reference"
                    readOnly
                    value={result.data.id}
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <Button
                    variant="outline"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(result.data.id);
                        setCopiedId(result.data.id);
                      } catch {
                        setError(
                          "Copy was unavailable. Select the refresh reference and copy it with your keyboard.",
                        );
                      }
                    }}
                  >
                    {copiedId === result.data.id
                      ? "Copied reference"
                      : "Copy reference"}
                  </Button>
                </div>
                <div className="github-result-filters">
                  <label className="form-field">
                    Search receipt repositories
                    <Input
                      value={repositorySearch}
                      maxLength={160}
                      onChange={(event) =>
                        setRepositorySearch(event.target.value)
                      }
                    />
                  </label>
                  <label className="form-field">
                    Repository results
                    <Select
                      value={scope}
                      onValueChange={(value: "all" | "changed" | "attention") =>
                        setResultScope(value)
                      }
                    >
                      <SelectTrigger aria-label="Repository results">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="attention">
                          Needs attention ({attentionItems.length})
                        </SelectItem>
                        <SelectItem value="changed">
                          Changed ({changedItems.length})
                        </SelectItem>
                        <SelectItem value="all">
                          All ({items.length})
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </label>
                </div>
                <p className="field-help" role="status">
                  Showing {visibleItems.length} of {items.length} repository
                  results. Needs attention includes collection failures, access
                  gaps, and cancellations.
                </p>
                {!visibleItems.length ? (
                  <p role="status">No matching repository results.</p>
                ) : null}
                <div className="github-results">
                  {visibleItems.map((item) => (
                    <article
                      key={item.repositoryId}
                      id={resultPrefix + item.repositoryId}
                      tabIndex={-1}
                      className="github-result"
                      aria-label={item.fullName}
                    >
                      <div className="source-card-heading">
                        <h3>{item.fullName}</h3>
                        <Badge variant="outline">
                          {GITHUB_OUTCOME_LABELS[githubCollectionOutcome(item)]}
                        </Badge>
                      </div>
                      <p className="field-help">
                        {item.changes == null
                          ? "Change comparison was not recorded."
                          : item.changes.length
                            ? "Changed: " +
                              item.changes
                                .map((change) => GITHUB_CHANGE_LABELS[change])
                                .join(", ")
                            : "Evidence unchanged."}
                      </p>
                      <p>{item.summary}</p>
                      <p className="field-help">
                        Observed: {displaySourceTime(item.observedAt)}.
                        Collection attempts: {item.attempts}.
                      </p>
                      {item.diagnostics ? (
                        <Disclosure
                          className="github-diagnostics"
                          title="Collection diagnostics"
                          description={`${item.diagnostics.requests} requests / ${item.diagnostics.pages} pages / ${(item.diagnostics.elapsedMs / 1000).toFixed(1)}s`}
                          icon={Clock3}
                        >
                          <p>
                            Counters cover this attempt. Elapsed time includes
                            waiting for GitHub.
                          </p>
                          <dl className="github-checks">
                            {item.diagnostics.endpoints.map((endpoint) => (
                              <div key={endpoint.key}>
                                <dt>{GITHUB_CHECK_LABELS[endpoint.key]}</dt>
                                <dd>
                                  {GITHUB_STOP_LABELS[endpoint.reason]}.{" "}
                                  {endpoint.requests} request
                                  {endpoint.requests === 1
                                    ? ""
                                    : "s"} started; {endpoint.pages} list page
                                  {endpoint.pages === 1 ? "" : "s"} read.
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </Disclosure>
                      ) : item.observedAt ? (
                        <p className="field-help">
                          Counters were not recorded for this older receipt.
                        </p>
                      ) : null}
                      {item.evidence ? (
                        <GitHubEvidenceList
                          requirements={
                            snapshot.repositories.find(
                              (repository) =>
                                repository.id === item.repositoryId &&
                                repository.fullName.toLowerCase() ===
                                  item.fullName.toLowerCase(),
                            )?.expectations.githubSecurity
                          }
                          evidence={item.evidence}
                          fullName={item.fullName}
                        />
                      ) : null}
                    </article>
                  ))}
                </div>
              </>
            ) : null}
            {error ? (
              <p role="alert" className="source-error">
                {error}
              </p>
            ) : null}
          </div>
          <div className="source-dialog-actions">
            <Button
              variant="outline"
              disabled={busy || result.isFetching || history.isFetching}
              onClick={() => {
                if (refreshId) void result.refetch();
                void history.refetch();
              }}
            >
              Refresh receipt
            </Button>
            {active ? (
              <Button
                variant="outline"
                disabled={
                  busy || !snapshot.capabilities.includes(CAPABILITY.OPERATE)
                }
                onClick={() => setConfirm(true)}
              >
                Cancel refresh
              </Button>
            ) : null}
            <Button variant="outline" disabled={busy} onClick={onClose}>
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={confirm}
        onOpenChange={(open) => {
          if (!busy) setConfirm(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this refresh?</AlertDialogTitle>
            <AlertDialogDescription>
              Pending work will stop. Completed repository evidence stays
              available; an in-flight read cannot publish after cancellation.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>
              Keep collecting
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void cancel();
              }}
            >
              {busy ? "Cancelling..." : "Cancel refresh"}
            </AlertDialogAction>
          </AlertDialogFooter>
          {error ? (
            <p role="alert" className="field-error">
              {error}
            </p>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function GitHubSources({ snapshot }: { snapshot: Snapshot }) {
  const [editor, setEditor] = useState<GitHubSource | "new" | null>(null);
  const [params, setParams] = useSearchParams();
  const [appEditing, setAppEditing] = useState(false);
  const view =
    params.get("view") === "authentication"
      ? "authentication"
      : params.get("view") === "connections"
        ? "connections"
        : "coverage";
  const setupId = params.get(ALERT_SETUP);
  const alertIds = view === "coverage" ? alertRepositoryIds(params) : null;
  const alertRepositories = alertIds
    ?.map((id) =>
      snapshot.repositories.find(
        (repo) => repo.id === id && repo.lifecycle === "active",
      ),
    )
    .filter((repo): repo is Repository => Boolean(repo));
  const showAlertSetup = view === "coverage" && params.has(ALERT_SETUP);
  function updateAlertSetup(values: Record<string, string>) {
    const current = new URLSearchParams(window.location.search);
    if (
      current.get(ALERT_SETUP) !== setupId ||
      current.get("workspace") !== snapshot.workspace.id ||
      (current.get("view") && current.get("view") !== "coverage")
    )
      return;
    for (const [key, value] of Object.entries(values)) current.set(key, value);
    setParams(current, { replace: true, preventScrollReset: true });
  }
  function closeAlertSetup() {
    setParams(
      (before) => {
        const after = new URLSearchParams(before);
        for (const key of [
          ALERT_SETUP,
          ALERT_REPOSITORY,
          ALERT_ATTEMPT,
          ALERT_SOURCE,
          ALERT_REFRESH,
        ])
          after.delete(key);
        return after;
      },
      { flushSync: true },
    );
    requestAnimationFrame(() => {
      const first = alertIds?.[0];
      (
        document.getElementById("configure-alerts-" + first) ??
        document.getElementById("github-sources-heading")
      )?.focus();
    });
  }
  const sourceId = params.get("source");
  const refreshId = params.get("refresh");
  const validReference =
    idSchema.safeParse(sourceId).success &&
    (refreshId === null || idSchema.safeParse(refreshId).success);
  const history = validReference
    ? { sourceId, refreshId: refreshId ?? undefined }
    : null;
  const [notice, setNotice] = useState("");
  const returnFocus = useRef<HTMLElement | null>(null);
  const sources = snapshot.connections.filter(
    (source): source is GitHubSource =>
      source.provider === "github" && Boolean(source.github),
  );
  const selected = sources.find((source) => source.id === history?.sourceId);
  function setHistory(next: { sourceId: string; refreshId?: string } | null) {
    setParams((before) => {
      const after = new URLSearchParams(before);
      after.delete("source");
      after.delete("refresh");
      if (next) {
        after.set("source", next.sourceId);
        if (next.refreshId) after.set("refresh", next.refreshId);
      }
      return after;
    });
  }
  function remember() {
    returnFocus.current = document.activeElement as HTMLElement | null;
  }
  return (
    <section
      className="source-settings"
      aria-labelledby="github-sources-heading"
    >
      <div className="source-section-heading">
        <div>
          <h1 className="page-title" id="github-sources-heading" tabIndex={-1}>
            <Github size={26} aria-hidden="true" />
            GitHub
          </h1>
        </div>
        <Button
          disabled={
            !snapshot.capabilities.includes(CAPABILITY.ADMIN) || appEditing
          }
          onClick={() => {
            remember();
            setEditor("new");
          }}
        >
          <Plus size={16} />
          Connect GitHub
        </Button>
      </div>
      {snapshot.capabilities.includes(CAPABILITY.ADMIN) &&
      snapshot.capabilities.includes(CAPABILITY.EDIT) &&
      !appEditing ? (
        <Link
          className="quiet-link"
          to={"/overview?connect=1&workspace=" + snapshot.workspace.id}
        >
          Import repositories from GitHub
        </Link>
      ) : null}
      <nav
        className="filter-tabs github-settings-tabs"
        aria-label="GitHub evidence views"
      >
        {(["coverage", "connections", "authentication"] as const).map(
          (value) => (
            <Button
              key={value}
              variant="ghost"
              aria-pressed={view === value}
              aria-current={view === value ? "page" : undefined}
              onClick={() =>
                setParams((before) => {
                  const after = new URLSearchParams(before);
                  if (value === "coverage") after.delete("view");
                  else after.set("view", value);
                  after.delete("source");
                  after.delete("refresh");
                  return after;
                })
              }
            >
              {value === "coverage" ? (
                <ShieldCheck size={16} aria-hidden="true" />
              ) : (
                <Link2 size={16} aria-hidden="true" />
              )}
              {value === "coverage"
                ? "Coverage"
                : value === "connections"
                  ? "Connections"
                  : "Authentication"}
            </Button>
          ),
        )}
      </nav>
      {!snapshot.capabilities.includes(CAPABILITY.ADMIN) ? (
        <p className="permission-notice">
          Only workspace owners can configure GitHub connections.
        </p>
      ) : view === "connections" && !snapshot.repositories.length ? (
        <p className="permission-notice">
          You can prepare a disabled, empty GitHub source before enrolling or
          transferring repositories.
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="save-notice">
          <Check size={16} />
          {notice}
        </p>
      ) : null}
      {(sourceId !== null || refreshId !== null) && !selected ? (
        <div role="alert" className="source-error">
          <p>
            {validReference
              ? "The selected GitHub connection is unavailable in this workspace. It may have been removed or your access may have changed."
              : "This refresh link is incomplete or invalid. Choose a connection's refresh history."}
          </p>
          <Button variant="outline" onClick={() => setHistory(null)}>
            Dismiss refresh link
          </Button>
        </div>
      ) : null}
      {view === "connections" && !sources.length ? (
        <div className="source-empty">
          <Github size={26} />
          <h2>No GitHub connections</h2>
          <p>
            Choose repositories and a workspace credential to collect evidence.
          </p>
        </div>
      ) : null}
      {view === "authentication" ? (
        <Suspense fallback={<p role="status">Opening authentication...</p>}>
          <GitHubApps snapshot={snapshot} onEditingChange={setAppEditing} />
        </Suspense>
      ) : showAlertSetup ? (
        idSchema.safeParse(setupId).success &&
        setupId &&
        alertRepositories?.length === alertIds?.length &&
        alertRepositories?.length ? (
          <Suspense
            fallback={<p role="status">Opening alert access setup...</p>}
          >
            <GitHubAlertAccess
              key={
                snapshot.workspace.id +
                ":" +
                setupId +
                ":" +
                alertRepositories.map((repo) => repo.fullName).join(",")
              }
              snapshot={snapshot}
              repositories={alertRepositories}
              setupId={setupId}
              attemptId={params.get(ALERT_ATTEMPT)}
              refreshId={
                idSchema.safeParse(params.get(ALERT_REFRESH)).success
                  ? params.get(ALERT_REFRESH)
                  : null
              }
              refreshSourceId={params.get(ALERT_SOURCE)}
              onRegistrationPrepared={(id) =>
                updateAlertSetup({ [ALERT_ATTEMPT]: id })
              }
              rememberRegistration={(id) =>
                rememberAlertRegistration(snapshot.workspace.id, id, params)
              }
              onRefresh={(source, id) =>
                updateAlertSetup({
                  [ALERT_SOURCE]: source,
                  [ALERT_REFRESH]: id,
                })
              }
              onRestart={() => {
                setParams(
                  (before) => {
                    const after = new URLSearchParams(before);
                    after.set(ALERT_SETUP, crypto.randomUUID());
                    for (const key of [
                      ALERT_ATTEMPT,
                      ALERT_SOURCE,
                      ALERT_REFRESH,
                    ])
                      after.delete(key);
                    return after;
                  },
                  { replace: true },
                );
              }}
              onClose={closeAlertSetup}
            />
          </Suspense>
        ) : (
          <div role="alert" className="source-error">
            <p>
              One or more repositories are unavailable. Start setup again from
              Coverage.
            </p>
            <Button variant="outline" onClick={closeAlertSetup}>
              Back to coverage
            </Button>
          </div>
        )
      ) : view === "coverage" ? (
        <GitHubCoverageView
          setupAlertAccess={(ids) => {
            setParams((before) => {
              const after = new URLSearchParams(before);
              after.set("workspace", snapshot.workspace.id);
              after.set(ALERT_SETUP, crypto.randomUUID());
              after.delete("source");
              after.delete("refresh");
              for (const id of ids) after.append(ALERT_REPOSITORY, id);
              return after;
            });
          }}
          snapshot={snapshot}
          edit={(id) => {
            const source = sources.find((item) => item.id === id);
            if (source) {
              remember();
              setEditor(source);
            }
          }}
          inspect={(sourceId, refreshId, target) => {
            returnFocus.current = target;
            setHistory({ sourceId, refreshId });
          }}
        />
      ) : (
        sources.map((source) => (
          <GitHubSourceCard
            key={snapshot.workspace.id + ":" + source.id}
            source={source}
            onDeleted={() => {
              setNotice("Deleted connection " + source.name);
              requestAnimationFrame(() => document.getElementById("github-sources-heading")?.focus());
            }}
            snapshot={snapshot}
            edit={() => {
              remember();
              setEditor(source);
            }}
            inspect={(refreshId, focusTarget) => {
              if (focusTarget) returnFocus.current = focusTarget;
              else remember();
              setHistory({ sourceId: source.id, refreshId });
            }}
          />
        ))
      )}
      {view === "connections" ? (
        <Disclosure title="About GitHub collection" icon={CircleHelp}>
          <p>
            Collection is read-only. Current evidence or a successful collection
            does not mean CI passed or that no security findings exist.
          </p>
          <p>Missing permissions leave checks unknown.</p>
        </Disclosure>
      ) : null}
      {editor ? (
        <GitHubEditor
          initial={editor === "new" ? undefined : editor}
          snapshot={snapshot}
          onClose={() => setEditor(null)}
          onSaved={(source) =>
            setNotice(source.name + ": GitHub settings saved")
          }
          returnFocus={returnFocus.current}
        />
      ) : null}
      {selected ? (
        <GitHubRefreshDialog
          key={selected.id + ":" + (history?.refreshId ?? "latest")}
          source={selected}
          snapshot={snapshot}
          initialId={history?.refreshId}
          onClose={() => setHistory(null)}
          returnFocus={returnFocus.current}
          onSelect={(id) =>
            setHistory({ sourceId: selected.id, refreshId: id })
          }
        />
      ) : null}
    </section>
  );
}
