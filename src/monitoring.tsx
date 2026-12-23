import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  History,
  Clock3,
  Monitor,
  Plus,
  RefreshCw,
  Settings2,
  FolderGit2,
} from "lucide-react";
import { CAPABILITY, type Snapshot } from "../shared/domain";
import {
  MONITOR_LIMITS,
  type MonitorConnection,
  type MonitorResult,
  type MonitorReview,
  type MonitorTargetStatus,
  type MonitorTargetScan,
} from "../shared/monitoring";
import { monitorTargetStatusMatches } from "../shared/monitoring-freshness";
import {
  MonitorTargetFilters,
  MonitorTargetScanNote,
  useMonitorTargetSearch,
} from "./monitoring-target-filters";
import type { ResourceLinks } from "../shared/resource-links";
import { command } from "./lib/api";
import { Button } from "./components/ui/button";
import { ActionMenu } from "./components/ui/action-menu";
import { Badge } from "./components/ui/badge";
import { Disclosure } from "./components/ui/disclosure";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog";
import {
  RelatedRepositoryLinks,
  RepositoryContext,
  ResourceRepositoriesEditor,
  RESOURCE_REQUEST_TIMEOUT_MS,
} from "./resource-repositories";
import {
  MonitorError,
  MonitorTime,
  MonitorTargetFacts,
} from "./monitoring-components";
import {
  MonitorEvidence,
  MonitorCheckTimes,
  MonitorExecution,
  MonitoringEvidenceClock,
  useMonitoringClock,
} from "./monitoring-evidence";
import { MonitoringProbe } from "./monitoring-probe";
import { MonitoringConfigurationEditor } from "./monitoring-editor";
import { MonitoringConnectionEditor } from "./monitoring-connection";
import {
  monitoringAccessIssue,
  MonitoringSetupHelp,
  SETUP_REQUEST,
  useMonitorProviders,
} from "./monitoring-setup";
import { MonitoringReview } from "./monitoring-review";
import {
  MonitoringIncidentDetail,
  MonitoringIncidents,
  MonitorPagination,
  type MonitorResponse,
} from "./monitoring-incidents";
import { ResourceProjectEditor } from "./resource-project";
import "./sources.css";
import "./hooks.css";
import "./monitoring.css";

const VIEWS = ["targets", "incidents", "history"] as const;
type TargetsResponse = MonitorResponse<MonitorResult<"targets">> & {
  repositoryLinks: ResourceLinks[];
  scan?: MonitorTargetScan;
};
function MonitoringSummary({
  data,
  onIncidents,
}: {
  data: MonitorResult<"snapshot">;
  onIncidents: () => void;
}) {
  return (
    <section className="hook-summary" aria-label="Endpoint Monitor evidence">
      <div className="monitor-status-strip">
      <MonitorExecution data={data} compact />
      <dl className="hook-metrics">
        <div>
          <dt>Open incidents</dt>
          <dd>
            <Button variant="ghost" onClick={onIncidents}>
              {data.openIncidents.count}
              {data.openIncidents.truncated ? "+" : ""}
              <ArrowRight size={16} aria-hidden="true" />
            </Button>
          </dd>
        </div>
        <div>
          <dt>Pending notifications</dt>
          <dd>
            {data.pendingDeliveries.count}
            {data.pendingDeliveries.truncated ? "+" : ""}
          </dd>
        </div>
      </dl>
      </div>
      {!data.runtimeConfigured || !data.enabled ? (
        <p className="hook-signal-alert">
          {!data.runtimeConfigured ? "Scheduled checks are not configured." : "Scheduled checks are disabled."}
          {" "}Ask the deployment owner to enable scheduling in Endpoint Monitor.
        </p>
      ) : null}
      <Disclosure title="Schedule and evidence details" icon={Clock3}>
        <p>Read <MonitorTime value={data.readAt} />. Counts with + are lower bounds.</p>
        <p>
          Scheduled checks: {!data.runtimeConfigured ? "not configured" : data.enabled ? "enabled" : "disabled"}.
          {" "}This setting does not verify execution.
        </p>
        <p>
          {data.configuration
            ? data.configuration.targetCount + " targets. Configuration revision " + data.configuration.revision + "."
            : "No target configuration is saved."}{" "}
          Counts cover retained records at read time.
        </p>
        {data.execution.lastRun ? (
          <p>
            Last completed run: <MonitorTime value={data.execution.lastRun.completedAt} />.
            {" "}Scheduled for <MonitorTime value={data.execution.lastRun.scheduledAt} />.
            {" "}{data.execution.lastRun.enabled
              ? `Checks passed: ${data.execution.lastRun.succeededProbes}; failed: ${data.execution.lastRun.failedProbes}; phase errors: ${data.execution.lastRun.phaseErrors}; notification failures: ${data.execution.lastRun.deliveriesFailed}.`
              : "Probing was disabled for this run."}
          </p>
        ) : null}
        <p>
          Scheduler runs are expected every minute, with two minutes of grace.
          Target checks follow their configured interval.
        </p>
        <p>
          A pass records one check, not continuous uptime. Incidents and scheduled checks remain separate from manual diagnostics.
        </p>
        <p>
          Notifications:{" "}
          {data.deliveryEnabled === null
            ? "not configured"
            : data.deliveryEnabled
              ? "enabled"
              : "disabled"}
          . Analytics signals:{" "}
          {data.analyticsEnabled === null
            ? "not configured"
            : data.analyticsEnabled
              ? "enabled"
              : "disabled"}
          . These settings do not verify delivery or execution.
        </p>
      </Disclosure>
    </section>
  );
}
function MonitoringTargets({
  snapshot,
  connection,
  canConfigure,
  onInspect,
  onEdit,
}: {
  snapshot: Snapshot;
  connection: MonitorConnection;
  onInspect: (id: string) => void;
  onEdit: (id: string) => void;
  canConfigure: boolean;
}) {
  const workspaceId = snapshot.workspace.id;
  const client = useQueryClient();
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<MonitorTargetStatus>("all");
  const now = useMonitoringClock();
  const searchReady = useMonitorTargetSearch(search);
  const cursor = cursors.at(-1) ?? null;
  const key = [
    "monitoring",
    workspaceId,
    "targets",
    connection.id,
    connection.revision,
  ];
  const query = useQuery({
    queryKey: [...key, search, status, cursor],
    queryFn: ({ signal }) =>
      command<TargetsResponse>(
        "monitoring_targets",
        { workspaceId, connectionId: connection.id, cursor, search, status },
        signal,
      ),
    staleTime: MONITOR_LIMITS.REFRESH_MS,
    refetchOnMount: "always",
    refetchInterval: cursor ? false : MONITOR_LIMITS.REFRESH_MS,
    retry: false,
    enabled: searchReady,
  });
  const data = monitoringAccessIssue(query.error) ? undefined : query.data?.result;
  const canProbe = !query.isError && snapshot.capabilities.includes(CAPABILITY.OPERATE) &&
    Boolean(query.data?.capabilities.includes("probe"));
  const repositoryLabels = new Map(query.data?.repositoryLinks.map((link) => {
    const count = link.repositoryIds.length;
    return [link.resourceKey, count ? count + (count === 1 ? " repository" : " repositories") : "No repository linked"];
  }));
  const items =
    data?.items.filter((target) =>
      monitorTargetStatusMatches(target.evidence, status, now),
    ) ?? [];
  const filtered = Boolean(search.trim() || status !== "all");
  function refresh() {
    if (!cursor) void query.refetch();
    else {
      void client.invalidateQueries({ queryKey: key });
      setCursors([null]);
    }
  }
  if (!filtered && !cursor && !query.isError && data && !data.items.length && !data.nextCursor)
    return (
      <section className="monitor-setup">
        <h2>No targets configured</h2>
        <p>{canConfigure
          ? "Review a public health URL, then link the target to its repository to see scheduled results."
          : snapshot.capabilities.includes(CAPABILITY.OPERATE)
            ? "Ask the deployment owner for configure permission to add a target."
            : "Ask a workspace operator with configure permission to add a target."}</p>
        <div className="hook-actions">
          {canConfigure ? (
            <Button onClick={() => onEdit(":new")}>
              <Plus aria-hidden="true" /> Add first target
            </Button>
          ) : null}
          <Button variant="ghost" disabled={query.isFetching} onClick={refresh}>
            <RefreshCw aria-hidden="true" /> Refresh targets
          </Button>
        </div>
      </section>
    );
  return (
    <section className="hook-section" aria-labelledby="monitor-targets-title">
      <div className="hook-section-heading">
        <div>
          <h2 id="monitor-targets-title">Monitor targets</h2>
        </div>
        <div className="hook-actions">
          <Button
            variant="outline"
            disabled={query.isFetching}
            onClick={refresh}
          >
            <RefreshCw size={16} aria-hidden="true" /> Refresh targets
          </Button>
        </div>
      </div>
      <MonitorTargetFilters
        search={search}
        status={status}
        onSearch={(value) => {
          setSearch(value);
          setCursors([null]);
        }}
        onStatus={(value) => {
          setStatus(value);
          setCursors([null]);
        }}
      />
      {!snapshot.capabilities.includes(CAPABILITY.OPERATE) ? (
        <p className="permission-notice">Your role can view monitoring but cannot run diagnostics.</p>
      ) : query.data && !canProbe ? <p className="permission-notice">Probe permission is not enabled for this connection.</p> : null}
      {query.error ? <MonitorError error={query.error} /> : null}
      {query.isPending ? <p role="status">Loading monitor targets...</p> : null}
      {data ? (
        <>
          <div className="monitor-card-list">
            {items.map((target) => (
              <article className="monitor-card monitor-target-row" key={target.id}>
                <div className="monitor-target-identity">
                  <h3><button className="monitor-target-name" onClick={() => onInspect(target.id)}>{target.id}</button></h3>
                  <p className="monitor-private-url">{target.url}</p>
                  <p className="monitor-linked">
                    <FolderGit2 size={14} aria-hidden="true" />
                    {repositoryLabels.get(target.id) ?? "Repository links unavailable"}
                  </p>
                </div>
                <div className="monitor-target-evidence">
                  <MonitorEvidence evidence={target.evidence} />
                  <MonitorCheckTimes evidence={target.evidence} compact />
                </div>
                <div className="monitor-row-actions">
                  <MonitoringProbe
                    key={snapshot.principal.subject + "/" + target.id}
                    workspaceId={workspaceId} actor={snapshot.principal.subject}
                    connectionId={connection.id} connectionRevision={connection.revision}
                    configurationRevision={data.configuration?.revision ?? 0} targetId={target.id}
                    allowed={canProbe && Boolean(data.configuration)}
                    canOperate={snapshot.capabilities.includes(CAPABILITY.OPERATE)}
                  />
                  {canConfigure && !query.isError ? <Button variant="ghost" onClick={() => onEdit(target.id)}>Edit</Button> : null}
                </div>
              </article>
            ))}
          </div>
          {!items.length ? (
            <div className="hook-empty">
              <Activity size={28} aria-hidden="true" />
              <h3>No matching targets in this scan.</h3>
              <p>Try another search or evidence filter. Continue to the next page when more targets remain.</p>
            </div>
          ) : null}
          <MonitorTargetScanNote
            scan={query.data?.scan}
            hasMore={Boolean(data.nextCursor)}
          />
          <p className="hook-muted">
            Read <MonitorTime value={data.readAt} />.
          </p>
          <MonitorPagination
            label="Targets"
            page={cursors.length}
            previous={
              cursors.length > 1 ? () => setCursors(cursors.slice(0, -1)) : null
            }
            next={
              data.nextCursor
                ? () => setCursors([...cursors, data.nextCursor])
                : null
            }
            pending={query.isFetching}
          />
        </>
      ) : null}
    </section>
  );
}
function MonitoringTargetDetail({
  snapshot,
  connection,
  targetId,
  onClose,
  onEdit,
  onIncidents,
  onReceipt,
  returnFocus,
}: {
  snapshot: Snapshot;
  connection: MonitorConnection;
  targetId: string;
  onClose: () => void;
  onEdit: () => void;
  onIncidents: () => void;
  onReceipt: (id: string) => void;
  returnFocus: HTMLElement | null;
}) {
  const [params] = useSearchParams();
  const [linking, setLinking] = useState(false);
  const [projectLinking, setProjectLinking] = useState(false);
  const projectButton = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState("");
  const linkButton = useRef<HTMLButtonElement>(null);
  const attempt = useRef<{ revision: number; id: string } | null>(null);
  const workspaceId = snapshot.workspace.id;
  const query = useQuery({
    queryKey: [
      "monitoring",
      workspaceId,
      "target",
      connection.id,
      connection.revision,
      targetId,
    ],
    queryFn: ({ signal }) =>
      command<TargetsResponse>(
        "monitoring_target",
        { workspaceId, connectionId: connection.id, targetId },
        signal,
      ),
    retry: false,
  });
  const data = monitoringAccessIssue(query.error) ? undefined : query.data?.result;
  const target = data?.items[0];
  const linkedIds = query.data?.repositoryLinks.find(
    (value) => value.resourceKey === targetId,
  )?.repositoryIds ?? [];
  const canConfigure =
    snapshot.capabilities.includes(CAPABILITY.OPERATE) &&
    query.data?.capabilities.includes("configure");
  async function remove() {
    if (busy || !data?.configuration || !target) return;
    const revision = data.configuration.revision;
    if (attempt.current?.revision !== revision)
      attempt.current = { revision, id: crypto.randomUUID() };
    setBusy(true);
    setError(null);
    try {
      const prepared = await command<MonitorReview>(
        "monitoring_configuration_plan",
        {
          workspaceId,
          connectionId: connection.id,
          connectionRevision: connection.revision,
          configurationRevision: revision,
          reviewId: attempt.current.id,
          change: { kind: "target", action: "remove", targetId, target: null },
        },
        AbortSignal.timeout(RESOURCE_REQUEST_TIMEOUT_MS),
      );
      onReceipt(prepared.id);
    } catch (failure) {
      setError(failure);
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
          className="monitor-editor-dialog"
          showCloseButton={!busy}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (returnFocus?.isConnected
              ? returnFocus
              : document.querySelector<HTMLElement>("#main-content")
            )?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>{targetId}</DialogTitle>
            <DialogDescription>
              Endpoint configuration and recorded checks.
            </DialogDescription>
          </DialogHeader>
          {query.isPending ? <p role="status">Loading target...</p> : null}
          {query.error || error ? (
            <MonitorError error={error ?? query.error} />
          ) : null}
          {notice ? (
            <p className="save-notice" role="status">
              {notice}
            </p>
          ) : null}
          {target ? (
            <>
              <MonitorEvidence evidence={target.evidence} />
              <MonitorCheckTimes evidence={target.evidence} />
              <Disclosure title="Check configuration" icon={Settings2}>
                <MonitorTargetFacts target={target} />
              </Disclosure>
              <p className="hook-muted">
                Evidence recorded{" "}
                <MonitorTime value={target.evidence.observedAt} />.{" "}
                {target.evidence.configurationMatches === false
                  ? "This evidence belongs to a different configuration."
                  : ""}
                {target.evidence.status
                  ? " HTTP " + target.evidence.status + "."
                  : ""}
                {target.evidence.errorCode
                  ? " " + target.evidence.errorCode + "."
                  : ""}
              </p>
              {linkedIds.length ? (
                <RelatedRepositoryLinks snapshot={snapshot} ids={linkedIds} />
              ) : snapshot.capabilities.includes(CAPABILITY.EDIT) && !query.isError ? (
                <div className="monitor-setup-help">
                  <p>Link this target to show scheduled checks on its repository.</p>
                  <Button variant="outline" disabled={busy} onClick={(event) => {
                    linkButton.current = event.currentTarget;
                    setLinking(true);
                  }}>
                    <FolderGit2 aria-hidden="true" /> Link repository
                  </Button>
                </div>
              ) : null}
            </>
          ) : data ? (
            <p className="hook-notice">
              This target is no longer in the executing configuration. Its
              repository links and historical activity remain available.
            </p>
          ) : null}
          <div className="hook-actions">
            {target && canConfigure ? <Button disabled={busy || query.isError} onClick={onEdit}>Edit target</Button> : null}
            <Button variant="outline" disabled={busy} onClick={onIncidents}>View incidents</Button>
            <ActionMenu label="target actions" actions={[
              { label: "Related repositories", disabled: busy, onSelect: (trigger) => { linkButton.current = trigger; setLinking(true); } },
              { label: "Project association", disabled: busy, onSelect: (trigger) => { projectButton.current = trigger; setProjectLinking(true); } },
              { label: "Reload target", disabled: busy || query.isFetching, onSelect: () => { void query.refetch(); } },
              ...(target && canConfigure ? [{ label: "Review removal", disabled: busy || query.isError, onSelect: () => { void remove(); } }] : []),
            ]} />
          </div>
          {target && !canConfigure ? (
            <p className="permission-notice">
              {!snapshot.capabilities.includes(CAPABILITY.OPERATE)
                ? "Your role can inspect targets but cannot change provider configuration."
                : "This provider credential allows reads but not configuration changes."}
            </p>
          ) : null}
        </DialogContent>
      </Dialog>
      {projectLinking ? (
        <ResourceProjectEditor
          snapshot={snapshot}
          reference={{
            workspaceId,
            kind: "monitor",
            connectionId: connection.id,
            resourceKey: targetId,
          }}
          suggestedProjectId={params.get("project") ?? undefined}
          returnFocus={projectButton.current}
          onClose={() => setProjectLinking(false)}
          onSaved={() =>
            setNotice(
              "Project association saved. Endpoint Monitor configuration is unchanged.",
            )
          }
        />
      ) : null}
      {linking ? (
        <ResourceRepositoriesEditor
          snapshot={snapshot}
          reference={{
            workspaceId,
            kind: "monitor",
            connectionId: connection.id,
            resourceKey: targetId,
          }}
          suggestedRepositoryId={
            snapshot.repositories.find(
              (value) => value.id === params.get("repository"),
            )?.id
          }
          returnFocus={linkButton.current}
          onClose={() => setLinking(false)}
          onSaved={() =>
            setNotice(
              "Repository links saved. Endpoint Monitor configuration is unchanged.",
            )
          }
        />
      ) : null}
    </>
  );
}
function MonitoringHistory({
  snapshot,
  onReceipt,
}: {
  snapshot: Snapshot;
  onReceipt: (id: string) => void;
}) {
  const query = useQuery({
    queryKey: ["monitoring", snapshot.workspace.id, "history"],
    queryFn: ({ signal }) =>
      command<
        {
          id: string;
          planId: string;
          status: string;
          summary: string;
          updatedAt: string;
        }[]
      >("monitoring_history", { workspaceId: snapshot.workspace.id }, signal),
  });
  return (
    <section className="hook-section" aria-labelledby="monitor-history-title">
      <div className="hook-section-heading">
        <div>
          <h2 id="monitor-history-title">Workspace monitoring operations</h2>
          <p>
            The latest {MONITOR_LIMITS.HISTORY} operations requested through HQ,
            across its monitoring connections. Provider incident history also
            includes decisions made outside HQ.
          </p>
        </div>
        <History size={22} aria-hidden="true" />
      </div>
      {query.error ? <MonitorError error={query.error} /> : null}
      {query.isPending ? (
        <p role="status">Loading operation receipts...</p>
      ) : null}
      {query.data ? (
        query.data.length ? (
          <div className="hook-history">
            {query.data.map((item) => (
              <article key={item.id}>
                <div>
                  <Badge variant="outline">
                    {item.status === "succeeded"
                      ? "Accepted"
                      : item.status === "failed"
                        ? "Not accepted"
                        : "Needs reconciliation"}
                  </Badge>
                  <p>{item.summary}</p>
                  <MonitorTime value={item.updatedAt} />
                </div>
                <Button
                  variant="outline"
                  onClick={() => onReceipt(item.planId)}
                >
                  Open receipt
                </Button>
              </article>
            ))}
          </div>
        ) : (
          <div className="hook-empty">
            <History size={28} aria-hidden="true" />
            <h3>No monitoring operations requested through HQ</h3>
            <p>
              Confirmed changes and their recovery receipts will appear here.
              Reading or preparing a review does not execute it.
            </p>
          </div>
        )
      ) : null}
    </section>
  );
}
export function MonitoringView({ snapshot }: { snapshot: Snapshot }) {
  return (
    <MonitoringEvidenceClock>
      <MonitoringWorkspace snapshot={snapshot} />
    </MonitoringEvidenceClock>
  );
}
function MonitoringWorkspace({ snapshot }: { snapshot: Snapshot }) {
  const [params, setParams] = useSearchParams();
  const [editingConnection, setEditingConnection] = useState<string | null>(
    null,
  );
  const [editingTarget, setEditingTarget] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const focus = useRef<HTMLElement | null>(null);
  const workspaceId = snapshot.workspace.id;
  const canAdmin = snapshot.capabilities.includes(CAPABILITY.ADMIN);
  const connections = useQuery({
    queryKey: ["monitoring", workspaceId, "connections"],
    queryFn: ({ signal }) =>
      command<MonitorConnection[]>(
        "monitoring_connections",
        { workspaceId },
        signal,
      ),
  });
  const firstRun = connections.isSuccess && !connections.data.length;
  const providers = useMonitorProviders(workspaceId, firstRun && canAdmin);
  const connectionId = params.get("connection") ??
    connections.data?.find((item) => item.enabled && item.available)?.id ??
    connections.data?.[0]?.id;
  const selected = connections.data?.find((value) => value.id === connectionId);
  const active = Boolean(selected?.enabled && selected.available);
  const view = VIEWS.find((value) => value === params.get("view")) ?? "targets";
  const targetId = params.get("target");
  const incidentId = params.get("incident");
  const planId = params.get("review");
  const status =
    params.get("status") === "resolved"
      ? "resolved"
      : params.get("status") === "all"
        ? "all"
        : "open";
  const summary = useQuery({
    queryKey: [
      "monitoring",
      workspaceId,
      "snapshot",
      connectionId,
      selected?.revision,
    ],
    queryFn: ({ signal }) =>
      command<MonitorResponse<MonitorResult<"snapshot">>>(
        "monitoring_snapshot",
        { workspaceId, connectionId },
        signal,
      ),
    enabled: active && view !== "history",
    retry: false,
    staleTime: MONITOR_LIMITS.REFRESH_MS,
    refetchInterval: MONITOR_LIMITS.REFRESH_MS,
  });
  const accessIssue = monitoringAccessIssue(summary.error);
  const noTargets =
    view === "targets" && summary.isSuccess && !summary.data.result.configuration?.targetCount;
  const canConfigure =
    snapshot.capabilities.includes(CAPABILITY.OPERATE) &&
    Boolean(summary.data?.capabilities.includes("configure")) &&
    !summary.isError;
  function navigate(fields: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    next.set("workspace", workspaceId);
    if (connectionId) next.set("connection", connectionId);
    for (const [key, value] of Object.entries(fields)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    setParams(next);
  }
  const evidence = summary.data && !accessIssue ? (
    <MonitoringSummary
      data={summary.data.result}
      onIncidents={() => navigate({ view: "incidents", status: "open", target: null })}
    />
  ) : null;
  function rememberFocus() {
    focus.current = document.activeElement as HTMLElement | null;
  }
  function receipt(id: string) {
    navigate({ review: id, target: null, incident: null });
  }
  return (
    <div className="hooks-workspace monitoring-workspace">
      <RepositoryContext snapshot={snapshot} section="monitoring" />
      <div className="page-heading">
        <div>
          <h1 className="page-title" tabIndex={-1}>
            <Monitor size={28} aria-hidden="true" /> Monitoring
          </h1>
        </div>
        <div className="hook-actions">
          {active && canConfigure && !noTargets ? (
            <Button onClick={() => {
              rememberFocus();
              setEditingTarget(":new");
            }}>
              <Plus size={16} aria-hidden="true" /> Add target
            </Button>
          ) : null}
          <ActionMenu
            label="Monitoring actions"
            actions={[
              ...(active && canConfigure ? [
                {
                  label: "Schedule and defaults",
                  onSelect: (trigger: HTMLButtonElement) => {
                    focus.current = trigger;
                    setEditingTarget(":defaults");
                  },
                },
              ] : []),
              ...(canAdmin && connections.data?.length ? [
                {
                  label: "Connect Endpoint Monitor",
                  onSelect: (trigger: HTMLButtonElement) => {
                    focus.current = trigger;
                    setEditingConnection(":new");
                  },
                },
              ] : []),
            ]}
          />
        </div>
      </div>
      {notice ? (
        <p className="save-notice" role="status">
          {notice}
        </p>
      ) : null}
      {connections.error ? (
        <>
          <MonitorError error={connections.error} />
          <Button
            variant="outline"
            disabled={connections.isFetching}
            onClick={() => void connections.refetch()}
          >
            Retry loading connections
          </Button>
        </>
      ) : null}
      {connections.isPending ? (
        <p role="status">Loading monitoring connections...</p>
      ) : null}
      {firstRun ? (
        <section className="monitor-setup">
          <h2>Monitor your endpoints</h2>
          <p>
            See scheduled checks and incidents alongside the repositories they affect.
            Connect Endpoint Monitor to see existing targets or add a public URL.
          </p>
          {!canAdmin ? (
            <p>Ask a workspace owner to connect Endpoint Monitor.</p>
          ) : providers.isPending ? (
            <p role="status">Looking for approved providers...</p>
          ) : providers.error ? (
            <>
              <MonitorError error={providers.error} />
              <Button variant="outline" disabled={providers.isFetching}
                onClick={() => void providers.refetch()}>Retry loading providers</Button>
            </>
          ) : providers.data.some((item) => item.available) ? (
            <Button onClick={() => {
              rememberFocus();
              setEditingConnection(":new");
            }}>
              <Plus aria-hidden="true" /> Connect Endpoint Monitor
            </Button>
          ) : (
            <>
              <h3>{providers.data.length ? "Private binding unavailable" : "No approved provider"}</h3>
              <MonitoringSetupHelp workspaceId={workspaceId} request={SETUP_REQUEST}>
                <Button size="sm" disabled={providers.isFetching}
                  onClick={() => void providers.refetch()}>
                  <RefreshCw aria-hidden="true" /> Check again
                </Button>
              </MonitoringSetupHelp>
            </>
          )}
        </section>
      ) : null}
      {connections.data?.length ? (
        <div className="hook-connection-bar">
          <div className="hook-field">
            <label className="sr-only" htmlFor="monitor-connection">Connection</label>
            <Select
              value={selected?.id ?? ""}
              onValueChange={(id) =>
                navigate({
                  connection: id,
                  target: null,
                  incident: null,
                  review: null,
                })
              }
            >
              <SelectTrigger
                id="monitor-connection"
                aria-label="Endpoint Monitor connection"
              >
                <SelectValue placeholder="Select a connection" />
              </SelectTrigger>
              <SelectContent>
                {connections.data.map((value) => (
                  <SelectItem key={value.id} value={value.id}>
                    {value.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {selected ? (
            <>
              <Badge variant="outline">
                {!selected.enabled
                  ? "Disabled in HQ"
                  : !selected.available
                    ? "Provider unavailable"
                    : view === "history"
                      ? "Enabled in HQ"
                      : summary.isError
                        ? "Read failed"
                        : summary.isPending ? "Checking access" : "Access verified"}
              </Badge>
              {canAdmin ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Connection settings"
                  title="Connection settings"
                  onClick={() => {
                    rememberFocus();
                    setEditingConnection(selected.id);
                  }}
                >
                  <Settings2 size={16} aria-hidden="true" />
                </Button>
              ) : null}
            </>
          ) : (
            <p className="hook-notice">
              The selected connection is not available in this workspace.
            </p>
          )}
        </div>
      ) : null}
      {connections.data?.length ? <nav className="hook-views" aria-label="Monitoring views">
        {VIEWS.map((value) => (
          <Button
            key={value}
            variant={value === view ? "secondary" : "ghost"}
            aria-current={value === view ? "page" : undefined}
            onClick={() =>
              navigate({ view: value, target: null, incident: null })
            }
          >
            {value === "history"
              ? "Operations"
              : value === "targets"
                ? "Targets"
                : "Incidents"}
          </Button>
        ))}
      </nav> : null}
      {view === "history" && connections.data?.length ? (
        <MonitoringHistory
          snapshot={snapshot}
          onReceipt={(id) => {
            rememberFocus();
            receipt(id);
          }}
        />
      ) : selected ? (
        active ? (
          <>
            {summary.error ? (
              <section className="monitor-setup">
                {accessIssue ? (
                  <>
                    <h2>Endpoint Monitor access needs attention</h2>
                    <p role="alert">{summary.error.message} Scheduled health is unknown.</p>
                    <MonitoringSetupHelp workspaceId={workspaceId} request={accessIssue} />
                  </>
                ) : (
                  <>
                    <MonitorError error={summary.error} />
                    {summary.data ? <p>Showing the last successful read. Retry for updated evidence.</p> : null}
                  </>
                )}
                <div className="hook-actions">
                  <Button variant="outline" disabled={summary.isFetching}
                    onClick={() => void summary.refetch()}>
                    <RefreshCw aria-hidden="true" /> Retry provider summary
                  </Button>
                  {canAdmin && accessIssue ? (
                    <Button variant="ghost" onClick={() => {
                      rememberFocus();
                      setEditingConnection(selected.id);
                    }}>Review connection</Button>
                  ) : null}
                </div>
              </section>
            ) : null}
            {summary.isPending ? (
              <p role="status">Reading provider evidence...</p>
            ) : noTargets ? null : evidence}
            {summary.isPending || accessIssue ? null : view === "targets" ? (
              <MonitoringTargets
                key={selected.id + "/" + selected.revision}
                snapshot={snapshot}
                connection={selected}
                canConfigure={canConfigure}
                onEdit={(id) => { rememberFocus(); setEditingTarget(id); }}
                onInspect={(id) => {
                  rememberFocus();
                  navigate({ target: id });
                }}
              />
            ) : (
              <MonitoringIncidents
                key={JSON.stringify([
                  selected.id,
                  selected.revision,
                  status,
                  targetId,
                ])}
                snapshot={snapshot}
                connection={selected}
                status={status}
                targetId={targetId}
                onFilter={(status, target) =>
                  navigate({ status, target, incident: null })
                }
                onInspect={(id) => {
                  rememberFocus();
                  navigate({ incident: id });
                }}
              />
            )}
            {noTargets ? evidence : null}
          </>
        ) : (
          <div className="monitor-setup">
            <h2>
              {selected.enabled
                ? "Provider connection unavailable"
                : "This HQ connection is disabled"}
            </h2>
            {selected.enabled ? (
              <>
                <MonitoringSetupHelp workspaceId={workspaceId} request={SETUP_REQUEST} />
                <Button variant="outline" disabled={connections.isFetching}
                  onClick={() => void connections.refetch()}>Check again</Button>
              </>
            ) : (
              <p>
                {canAdmin ? "Enable this connection in settings" : "Ask a workspace owner to enable this connection"}
                {" "}to resume reads and actions in HQ. Endpoint Monitor keeps running.
                Find previous receipts in Operations.
              </p>
            )}
            {canAdmin ? (
              <Button onClick={() => {
                rememberFocus();
                setEditingConnection(selected.id);
              }}>Review connection</Button>
            ) : null}
          </div>
        )
      ) : null}
      {editingConnection ? (
        <MonitoringConnectionEditor
          key={editingConnection}
          initial={connections.data?.find(
            (value) => value.id === editingConnection,
          )}
          snapshot={snapshot}
          returnFocus={focus.current}
          onClose={() => setEditingConnection(null)}
          onSaved={(value) => {
            setNotice(
              "Connection saved. Endpoint Monitor settings are unchanged.",
            );
            navigate({
              connection: value.id, view: "targets", target: null,
              incident: null, review: null, status: null,
            });
          }}
        />
      ) : null}
      {active && !summary.isPending && !accessIssue &&
      selected &&
      targetId &&
      view === "targets" &&
      !editingTarget &&
      !planId ? (
        <MonitoringTargetDetail
          key={selected.id + "/" + targetId}
          snapshot={snapshot}
          connection={selected}
          targetId={targetId}
          returnFocus={focus.current}
          onClose={() => navigate({ target: null })}
          onEdit={() => setEditingTarget(targetId)}
          onIncidents={() =>
            navigate({ view: "incidents", status: "all", target: targetId })
          }
          onReceipt={receipt}
        />
      ) : null}
      {active && selected && editingTarget ? (
        <MonitoringConfigurationEditor
          key={selected.id + "/" + editingTarget}
          snapshot={snapshot}
          connection={selected}
          targetId={editingTarget.startsWith(":") ? undefined : editingTarget}
          defaults={editingTarget === ":defaults"}
          returnFocus={focus.current}
          onClose={() => setEditingTarget(null)}
          onReceipt={receipt}
        />
      ) : null}
      {active && !summary.isPending && !accessIssue && selected && incidentId && !planId ? (
        <MonitoringIncidentDetail
          key={selected.id + "/" + incidentId}
          snapshot={snapshot}
          connection={selected}
          incidentId={incidentId}
          returnFocus={focus.current}
          onClose={() => navigate({ incident: null })}
          onReceipt={receipt}
        />
      ) : null}
      {planId ? (
        <MonitoringReview
          key={planId}
          snapshot={snapshot}
          planId={planId}
          returnFocus={focus.current}
          onClose={() => navigate({ review: null })}
          onViewTarget={(connection, target) => navigate({
            connection, target, view: "targets", review: null, incident: null, status: null,
          })}
        />
      ) : null}
    </div>
  );
}
