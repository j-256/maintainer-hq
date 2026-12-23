import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useMutation, useQueries, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  ChevronLeft,
  ChevronRight,
  CircleX,
  CircleHelp,
  Clock3,
  LayoutDashboard,
  RefreshCw,
  Search,
  Unplug,
} from "lucide-react";
import { CAPABILITY, type Snapshot } from "../shared/domain";
import {
  ATTENTION_CATEGORIES,
  ATTENTION_LABELS,
  ATTENTION_LIMITS,
  attentionHref,
  attentionResults,
  ageAttention,
  workspaceAttention,
  type AttentionConnection,
} from "../shared/attention";
import { operationalItem } from "../shared/attention-operations";
import { Button } from "./components/ui/button";
import { TriageGroup } from "./triage-row";
import { useTriage } from "./use-triage";
import { usePulls } from "./use-pulls";
import { triageGroups, TRIAGE_LIMITS } from "../shared/triage";
import { pullAttention } from "../shared/workspace-pulls";
import {
  FLEET_REVIEW_PARAM,
  type AccountStatus,
  type FleetDiscoveryResult,
} from "../shared/fleet-discovery";
import { Input } from "./components/ui/input";
import { Disclosure } from "./components/ui/disclosure";
import { command, RequestError } from "./lib/api";
import { useDateTime } from "./date-time";
import "./overview.css";

const ACCOUNT_STATUS_INTERVAL_MS = 5 * 60 * 1000;
const ATTENTION_PRESENTATION = {
  problem: { Icon: CircleX, tone: "danger" },
  review: { Icon: Clock3, tone: "warning" },
  coverage: { Icon: Unplug, tone: "warning" },
} as const;

function useAttentionClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const update = () => {
      clearInterval(timer);
      if (document.visibilityState === "visible") {
        setNow(Date.now());
        timer = setInterval(
          () => setNow(Date.now()),
          ATTENTION_LIMITS.CLOCK_MS,
        );
      }
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return now;
}

const Enrollment = lazy(() =>
  import("./fleet-enrollment").then((m) => ({ default: m.FleetEnrollment })),
);

export function OverviewView({ snapshot }: { snapshot: Snapshot }) {
  const [params, setParams] = useSearchParams();
  const [operationsExpanded, setOperationsExpanded] = useState(false);
  const dates = useDateTime();
  const now = useAttentionClock();
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const workspaceId = snapshot.workspace.id;
  const [enrolling, setEnrolling] = useState(false);
  const [discovery, setDiscovery] = useState<FleetDiscoveryResult | null>(null);
  const enrollmentButton = useRef<HTMLButtonElement>(null);
  const canEnroll =
    snapshot.capabilities.includes(CAPABILITY.ADMIN) &&
    snapshot.capabilities.includes(CAPABILITY.EDIT);
  const accounts = useQuery({
    queryKey: ["github-accounts", workspaceId, snapshot.principal.subject],
    enabled: canEnroll,
    queryFn: ({ signal }) =>
      command<AccountStatus[]>("fleet_account_status", { workspaceId }, signal),
    retry: false,
    refetchInterval: ACCOUNT_STATUS_INTERVAL_MS,
  });
  const pause = useMutation({
    mutationFn: (row: AccountStatus) =>
      command("fleet_account_pause", {
        workspaceId,
        sourceId: row.sourceId,
        policyRevision: row.policyRevision,
      }),
    onSettled: () => accounts.refetch(),
  });
  const pulls = usePulls(snapshot, now);
  const category =
    ATTENTION_CATEGORIES.find((value) => value === params.get("attention")) ??
    "all";
  const search = (params.get("q") ?? "").slice(0, 160);
  const page = Math.min(1000, Math.max(1, Number(params.get("page")) || 1));
  const operational = snapshot.connections.filter(
    (source) =>
      source.provider === "hookrelay" || source.provider === "endpoint-monitor",
  );
  const connectionPages = Math.max(
    1,
    Math.ceil(operational.length / ATTENTION_LIMITS.CONNECTIONS_VISIBLE),
  );
  const connectionPage = Math.min(
    connectionPages,
    Math.max(1, Math.floor(Number(params.get("connectionsPage")) || 1)),
  );
  const selected = operational.slice(
    (connectionPage - 1) * ATTENTION_LIMITS.CONNECTIONS_VISIBLE,
    connectionPage * ATTENTION_LIMITS.CONNECTIONS_VISIBLE,
  );
  const queries = useQueries({
    queries: selected.map((source) => ({
      queryKey: [
        source.provider === "hookrelay"
          ? "attention-hooks"
          : "attention-monitoring",
        workspaceId,
        source.id,
        source.revision,
      ],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        command<AttentionConnection>(
          "attention_connection",
          { workspaceId, connectionId: source.id, revision: source.revision },
          AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
        ),
      staleTime: ATTENTION_LIMITS.READ_FRESH_MS,
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    })),
  });
  const operationItems = queries.flatMap((query, index) => {
    const source = selected[index];
    if (query.error)
      return [
        ...(query.error instanceof RequestError &&
        [401, 403, 404, 409].includes(query.error.status)
          ? []
          : (query.data?.items ?? []).map((item) => ({
              ...item,
              expiresAt: new Date(0).toISOString(),
            }))),
        operationalItem(
          workspaceId,
          source,
          source.provider === "hookrelay" ? "hook" : "monitor",
          now,
          {
            id: "read-failed",
            category: "coverage",
            title: "Operational evidence could not be refreshed",
            reason:
              "Retry the preview or inspect the connection. A failed read is not evidence that its resources are failing.",
            expiresAt: null,
          },
        ),
      ];
    if (!query.data) return [];
    const items = query.data.items;
    if (now < Date.parse(query.data.readAt) + ATTENTION_LIMITS.READ_FRESH_MS)
      return items;
    return [
      ...items,
      operationalItem(
        workspaceId,
        source,
        source.provider === "hookrelay" ? "hook" : "monitor",
        now,
        {
          id: "read-stale",
          category: "coverage",
          title: "Operational preview needs a refresh",
          reason:
            "This preview is from the last read. Refresh operations to check for changes at the provider.",
          observedAt: query.data.readAt,
          expiresAt: null,
        },
      ),
    ];
  });
  const pending = queries.some((query) => query.isPending);
  const refreshing = queries.some((query) => query.isFetching);
  const all = [
    ...workspaceAttention(snapshot, now),
    ...pullAttention(pulls.pulls),
    ...operationItems,
  ].map((i) => ageAttention(i, now));
  const view = params.get("triage");
  const triage = useTriage(
    snapshot,
    all,
    !refreshing &&
      !pulls.query.isFetching &&
      !pulls.query.error &&
      !params.get("tracking") &&
      !search &&
      category === "all" &&
      !view &&
      connectionPage === 1,
    now,
  );
  const repos = new Map(snapshot.repositories.map((r) => [r.id, r]));
  const scope = params.get("tracking") ?? "";
  const tracking = ["maintained", "watchlist", "reference"].includes(scope)
    ? scope
    : "";
  const scoped = all.filter(
    (item) =>
      !tracking ||
      item.repositoryIds.some(
        (id) => repos.get(id)?.classification === tracking,
      ),
  );
  const saved = scoped.filter((item) => !!triage.status(item).mark);
  const active = scoped.filter((item) => !triage.status(item).mark);
  const fresh = active.filter((item) => triage.status(item).isNew);
  const showing = view === "saved" ? saved : view === "new" ? fresh : active;
  const { filtered, counts } = attentionResults(
    showing,
    snapshot,
    { category, search },
    now,
  );
  const groups = triageGroups(filtered, repos);
  const pages = Math.max(
    1,
    Math.ceil(groups.length / ATTENTION_LIMITS.PAGE_SIZE),
  );
  const currentPage = Math.min(pages, Math.floor(page));
  const offset = (currentPage - 1) * ATTENTION_LIMITS.PAGE_SIZE;
  const result = {
    counts,
    total: filtered.length,
    items: groups.slice(offset, offset + ATTENTION_LIMITS.PAGE_SIZE),
    page: currentPage,
    pages,
  };
  const hasFilters = !!(tracking || view || search || category !== "all");
  const failedSources = selected.filter((_, index) => queries[index].error);
  const differences =
    discovery?.candidates.filter((c) =>
      ["new", "changed", "conflict"].includes(c.state),
    ) ?? [];
  function navigate(fields: Record<string, string | null>, focus = false) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(fields)) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: "q" in fields, preventScrollReset: true });
    if (focus) requestAnimationFrame(() => summaryRef.current?.focus());
  }
  return (
    <>
      <div className="page-heading triage-heading">
        <div>
          <h1 className="page-title">
            <LayoutDashboard size={24} aria-hidden="true" />
            Overview
          </h1>
        </div>
        <div className="triage-links">
          <Link
            to={attentionHref("/repositories", workspaceId, {
              filter: "attention",
              sort: "attention",
              classification: "maintained",
            })}
          >
            Maintained repos
          </Link>
          <Link to={attentionHref("/pulls", workspaceId)}>Pull requests</Link>
          {canEnroll && accounts.data?.length ? (
            <Link
              to={attentionHref("/overview", workspaceId, { connect: "1" })}
            >
              Connect GitHub
            </Link>
          ) : null}
          {canEnroll ? (
            <button ref={enrollmentButton} onClick={() => setEnrolling(true)}>
              Review enrollment
            </button>
          ) : null}
        </div>
      </div>
      {canEnroll ? (
        <section
          className="account-coverage"
          aria-label="GitHub account coverage"
        >
          {pause.error ? <p role="alert">{pause.error.message}</p> : null}
          {accounts.data?.map((row) => {
            const missing = row.active - row.enrolled;
            const review = missing
              ? "Review " + missing + " missing"
              : row.changed || row.absent || row.issue
                ? "Review changes"
                : "Check account";
            return (
              <div key={row.sourceId}>
                <p>
                  <strong>{row.owner}</strong> {row.enrolled} of {row.active}{" "}
                  active repositories enrolled, {row.monitored} monitored
                  {row.changed ? " / " + row.changed + " changes" : null}
                  {row.absent
                    ? " / " + row.absent + " no longer visible"
                    : null}
                  <small>
                    {row.mode === "manual"
                      ? "Manual"
                      : row.mode === "automatic"
                        ? "Automatic enrollment"
                        : "Daily review"}{" "}
                    /{" "}
                    {row.issue
                      ? "Check access or settings. Last successful scan"
                      : "Checked"}{" "}
                    {dates.dateTime(row.checkedAt)}
                  </small>
                </p>
                <div className="triage-links">
                  <Link
                    to={attentionHref("/overview", workspaceId, {
                      connect: "1",
                      owner: row.owner,
                      source: row.sourceId,
                    })}
                  >
                    {review}
                  </Link>
                  {row.mode !== "manual" ? (
                    <details>
                      <summary>Schedule</summary>
                      <p>
                        Stop account discovery and automatic enrollment.
                        Evidence collection continues.
                      </p>
                      <button
                        disabled={pause.isPending}
                        aria-label={"Stop daily checks for " + row.owner}
                        onClick={() => pause.mutate(row)}
                      >
                        Stop daily checks
                      </button>
                    </details>
                  ) : null}
                </div>
              </div>
            );
          })}
          {!accounts.data?.length || accounts.error ? (
            <div>
              {accounts.error ? (
                <p role="alert">
                  GitHub enrollment coverage unavailable.{" "}
                  <button
                    className="quiet-link"
                    onClick={() => void accounts.refetch()}
                  >
                    Retry
                  </button>
                </p>
              ) : !accounts.data?.length ? (
                <p>
                  {snapshot.repositories.length
                    ? "Check which repositories are missing from HQ."
                    : "Bring your repositories into HQ and start checking for work."}
                </p>
              ) : null}
              {!accounts.data?.length ? (
                <Button
                  variant={snapshot.repositories.length ? "outline" : "default"}
                  asChild
                >
                  <Link
                    to={attentionHref("/overview", workspaceId, {
                      connect: "1",
                    })}
                  >
                    Connect GitHub
                  </Link>
                </Button>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
      <div
        className="attention-metrics"
        role="group"
        aria-label="Attention categories"
      >
        {ATTENTION_CATEGORIES.map((value) => {
          const { Icon, tone } = ATTENTION_PRESENTATION[value];
          return (
            <button
              type="button"
              className="attention-metric"
              key={value}
              data-tone={result.counts[value] ? tone : "neutral"}
              aria-pressed={category === value}
              onClick={() =>
                navigate({
                  attention: category === value ? null : value,
                  page: null,
                })
              }
            >
              <span className="attention-metric-label">
                <span className="attention-category-icon">
                  <Icon size={20} aria-hidden="true" />
                </span>
                {ATTENTION_LABELS[value]}
              </span>
              <strong>{result.counts[value]}</strong>
            </button>
          );
        })}
      </div>
      {canEnroll &&
      (enrolling ||
        params.has(FLEET_REVIEW_PARAM) ||
        params.get("enroll") === "1") ? (
        <Suspense fallback={<p role="status">Loading enrollment...</p>}>
          <Enrollment
            snapshot={snapshot}
            initialReviewId={params.get(FLEET_REVIEW_PARAM)}
            onDiscovery={setDiscovery}
            returnFocus={enrollmentButton.current}
            onReview={(id) => {
              setEnrolling(true);
              navigate({ [FLEET_REVIEW_PARAM]: id });
            }}
            onClose={() => {
              setEnrolling(false);
              if (params.has(FLEET_REVIEW_PARAM) || params.has("enroll"))
                navigate({ [FLEET_REVIEW_PARAM]: null, enroll: null });
            }}
          />
        </Suspense>
      ) : null}
      {canEnroll &&
      discovery?.evidence &&
      snapshot.connections.some(
        (c) =>
          c.id === discovery.source.id &&
          c.revision === discovery.source.revision,
      ) ? (
        <details className="triage-group">
          <summary>
            Last enrollment page /{" "}
            {discovery.scope.kind === "owner"
              ? discovery.scope.owner
              : "HQ inventory"}{" "}
            / {differences.length} differences,{" "}
            {
              discovery.candidates.filter((c) => c.state === "unavailable")
                .length
            }{" "}
            unavailable
          </summary>
          <p>
            {discovery.source.name} / Checked{" "}
            {dates.dateTime(discovery.evidence.observedAt)}.{" "}
            {discovery.nextScope ? "More pages available. " : ""}Use Review
            enrollment to check again before making changes.
          </p>
          {differences.map((c) => (
            <p key={c.key}>
              {c.repository?.fullName ?? c.lookupFullName} {c.state}{" "}
              {c.provider?.fullName} {c.provider?.archived ? "(archived)" : ""}
            </p>
          ))}
        </details>
      ) : null}
      {failedSources.map((source) => (
        <p key={source.id} className="triage-warning">
          {source.name} unavailable.{" "}
          <Link
            to={attentionHref(
              source.provider === "hookrelay" ? "/hooks" : "/monitoring",
              workspaceId,
              { connection: source.id },
            )}
          >
            Check connection and credentials
          </Link>
        </p>
      ))}
      {triage.error ? (
        <p role="alert">
          Personal choices could not be synchronized.{" "}
          <button className="quiet-link" onClick={triage.retry}>
            Reload choices
          </button>
        </p>
      ) : null}
      <div className="attention-toolbar">
        <div className="attention-search">
          <Search size={16} aria-hidden="true" />
          <Input
            aria-label="Search attention"
            value={search}
            placeholder="Search project, repository or reason"
            onChange={(event) =>
              navigate({ q: event.target.value, page: null })
            }
            maxLength={160}
          />
        </div>
        <Button
          variant={category === "all" && !view ? "secondary" : "outline"}
          aria-pressed={category === "all" && !view}
          onClick={() =>
            navigate({
              attention: null,
              triage: null,
              tracking: null,
              page: null,
            })
          }
        >
          All attention
        </Button>
        <select
          className="triage-tracking"
          aria-label="Tracking scope"
          value={tracking ?? ""}
          onChange={(e) => navigate({ tracking: e.target.value, page: null })}
        >
          <option value="">All tracking</option>
          <option value="maintained">Maintained</option>
          <option value="watchlist">Watchlist</option>
          <option value="reference">Reference</option>
        </select>
        <Button
          variant={view === "new" ? "secondary" : "ghost"}
          aria-pressed={view === "new"}
          onClick={() =>
            navigate({ triage: view === "new" ? null : "new", page: null })
          }
        >
          New since last visit {fresh.length}
        </Button>
        <Button
          variant={view === "saved" ? "secondary" : "ghost"}
          aria-pressed={view === "saved"}
          onClick={() =>
            navigate({ triage: view === "saved" ? null : "saved", page: null })
          }
        >
          Saved {saved.length}
        </Button>
        {hasFilters ? (
          <Button
            variant="ghost"
            onClick={() =>
              navigate({
                q: null,
                attention: null,
                triage: null,
                tracking: null,
                page: null,
              })
            }
          >
            Clear filters
          </Button>
        ) : null}
      </div>
      <p
        className="attention-results"
        ref={summaryRef}
        role="status"
        tabIndex={-1}
      >
        <span>
          {result.total
            ? `${result.total} attention items in ${groups.length} groups`
            : "No matching attention items"}
          {pending ? " / Checking operational previews" : ""}
        </span>
        <Link to={attentionHref("/pulls", workspaceId)}>
          PR samples /{" "}
          {pulls.query.error
            ? "Read failed"
            : pulls.query.isLoading
              ? "Loading"
              : pulls.current +
                " of " +
                pulls.active +
                " active repositories current"}
          {pulls.limited ? " (partial)" : ""}
        </Link>
      </p>
      {result.items.length ? (
        <ul className="overview-attention-list" aria-label="Attention items">
          {result.items.map((items) => (
            <TriageGroup
              items={items}
              key={items[0].id}
              snapshot={snapshot}
              triage={triage}
            />
          ))}
        </ul>
      ) : (
        <div className="attention-empty">
          <h2>
            {search
              ? "No matches"
              : view === "saved"
                ? "No acknowledged or snoozed items"
                : view === "new"
                  ? triage.hasVisit
                    ? "No new items"
                    : "No previous visit to compare"
                  : category === "review"
                    ? "No overdue reviews"
                    : category === "coverage"
                      ? "No coverage gaps in this view"
                      : "No observed problems in this view"}
          </h2>
          <p>
            {search
              ? "Try a project, repository or a shorter search."
              : view === "saved"
                ? "Open Details on a finding to acknowledge or snooze it."
                : "Evidence may be missing or incomplete. Check coverage and saved items."}
          </p>
          <Link to={attentionHref("/settings/github", workspaceId)}>
            Inspect GitHub evidence coverage
          </Link>
        </div>
      )}
      <nav className="attention-pagination" aria-label="Attention pagination">
        <span>
          Page {result.page} of {result.pages}
        </span>
        <div>
          <Button
            variant="outline"
            disabled={result.page === 1}
            onClick={() => navigate({ page: String(result.page - 1) }, true)}
          >
            <ChevronLeft size={16} aria-hidden="true" />
            Previous
          </Button>
          <Button
            variant="outline"
            disabled={result.page === result.pages}
            onClick={() => navigate({ page: String(result.page + 1) }, true)}
          >
            Next
            <ChevronRight size={16} aria-hidden="true" />
          </Button>
        </div>
      </nav>
      <section
        className="attention-operations"
        aria-label="Operational previews"
      >
        <div className="attention-operations-heading">
          <h2>
            <button
              type="button"
              aria-expanded={operationsExpanded}
              aria-controls="overview-operational-details"
              aria-describedby="overview-operational-status"
              onClick={() => setOperationsExpanded((value) => !value)}
            >
              <ChevronRight
                size={16}
                aria-hidden="true"
                className={
                  operationsExpanded ? "attention-expanded" : undefined
                }
              />
              <span>Operational connections</span>
            </button>
            <span
              className="attention-read-status"
              id="overview-operational-status"
            >
              {selected.length} of {operational.length} connections /{" "}
              {queries.some((query) => query.error)
                ? "Read failed"
                : pending
                  ? "Reading..."
                  : queries.some(
                        (query) =>
                          query.data &&
                          now >=
                            Date.parse(query.data.readAt) +
                              ATTENTION_LIMITS.READ_FRESH_MS,
                      )
                    ? "Refresh needed"
                    : selected.length
                      ? "Read"
                      : "Not configured"}
            </span>
          </h2>
          {!operational.some((item) => item.provider === "endpoint-monitor") ? (
            <Button variant="outline" size="sm" asChild>
              <Link to={attentionHref("/monitoring", workspaceId)}>Set up monitoring</Link>
            </Button>
          ) : null}
          {selected.length ? (
            <Button
              variant="outline"
              size="sm"
              aria-label="Refresh operations"
              disabled={refreshing}
              onClick={() =>
                queries.forEach((query) => {
                  void query.refetch();
                })
              }
            >
              <RefreshCw size={14} aria-hidden="true" />
              {refreshing ? "Reading..." : "Refresh"}
            </Button>
          ) : null}
        </div>
        <div id="overview-operational-details" hidden={!operationsExpanded}>
          {selected.length ? (
            <ul>
              {selected.map((source, index) => {
                const query = queries[index];
                const data = query.data;
                const stale =
                  data &&
                  now >=
                    Date.parse(data.readAt) + ATTENTION_LIMITS.READ_FRESH_MS;
                return (
                  <li key={source.id}>
                    <Link
                      to={attentionHref(
                        source.provider === "hookrelay"
                          ? "/hooks"
                          : "/monitoring",
                        workspaceId,
                        { connection: source.id },
                      )}
                    >
                      {source.name}
                    </Link>
                    <span>
                      {query.error
                        ? "Read failed"
                        : query.isPending
                          ? "Reading..."
                          : stale
                            ? "Refresh needed"
                            : "Preview read"}
                      {data ? " / " + dates.dateTime(data.readAt) : ""}
                    </span>
                    {query.error ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={query.isFetching}
                        onClick={() => void query.refetch()}
                        aria-label={"Retry " + source.name}
                      >
                        Retry
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>
              Hooks and Monitoring are not connected; their status is
              unobserved.{" "}
              <Link to={attentionHref("/hooks", workspaceId)}>Open Hooks</Link>{" "}
              or{" "}
              <Link to={attentionHref("/monitoring", workspaceId)}>
                Monitoring
              </Link>{" "}
              to connect them.
            </p>
          )}
          {connectionPages > 1 ? (
            <nav
              className="attention-pagination"
              aria-label="Operational connection pagination"
            >
              <span>
                Connections{" "}
                {(connectionPage - 1) * ATTENTION_LIMITS.CONNECTIONS_VISIBLE +
                  1}
                -
                {Math.min(
                  connectionPage * ATTENTION_LIMITS.CONNECTIONS_VISIBLE,
                  operational.length,
                )}{" "}
                of {operational.length}. Other connections are not in these
                counts.
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={connectionPage === 1}
                onClick={() =>
                  navigate({
                    connectionsPage: String(connectionPage - 1),
                    page: null,
                  })
                }
              >
                Previous connections
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={connectionPage === connectionPages}
                onClick={() =>
                  navigate({
                    connectionsPage: String(connectionPage + 1),
                    page: null,
                  })
                }
              >
                Next connections
              </Button>
            </nav>
          ) : null}
        </div>
      </section>
      <div className="triage-foot">
        <Link to={attentionHref("/settings/github", workspaceId)}>
          GitHub coverage
        </Link>
        <Link
          to={attentionHref("/dependencies", workspaceId, {
            view: "schedules",
          })}
        >
          Dependabot schedules
        </Link>
        <Link to={attentionHref("/repositories", workspaceId)}>
          View repositories
        </Link>
      </div>
      {all.length > TRIAGE_LIMITS.SEEN ? (
        <p>Visit comparison is limited to {TRIAGE_LIMITS.SEEN} findings.</p>
      ) : null}
      <Disclosure title="About these statuses" icon={CircleHelp}>
        <p>
          Problems come from observed evidence. Reviews are overdue decisions.
          Coverage gaps identify missing or incomplete evidence. Fresh evidence
          is required to verify repository health. Critical incidents and
          project importance come first, then visibility, CI, and operational
          failures. Open Details to acknowledge or snooze a finding privately.
          Changed findings return automatically. Saved items remain available
          under Saved.
        </p>
      </Disclosure>
    </>
  );
}
