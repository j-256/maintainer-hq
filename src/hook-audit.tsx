import { lazy, Suspense, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { FLEET_REVIEW_PARAM } from "../shared/fleet-discovery";
import { ResourceRepositoriesEditor } from "./resource-repositories";
import { ChevronDown, ScanSearch, TriangleAlert } from "lucide-react";
import { CAPABILITY, type Snapshot } from "../shared/domain";
import { assessHooks, FINDING_LABELS, isAuditExclusion, type AuditFailure, type Finding, PROFILE_EVENTS, PROFILE_LABELS, profileName, type AuditRow, type HookProfile } from "../shared/hook-audit";
import { HANDOFF_PROFILES } from "../shared/hook-handoff";
import { HOOK_SETUP_DESTINATIONS, type HookSetupConfiguration, type HookSetupReview } from "../shared/hook-setup";
import type { HookConnection } from "../shared/hooks";
import { Button } from "./components/ui/button";
import { Checkbox } from "./components/ui/checkbox";
import { Input } from "./components/ui/input";
import { StatusBadge, type StatusTone } from "./components/ui/status";
import { scanHooks, type HookScan } from "./hook-scan";
import { command } from "./lib/api";
import { HookError, HookTime, HOOK_REQUEST_TIMEOUT_MS } from "./hook-components";
import { HookDestinations } from "./hook-policy-editor";
import "./hook-audit.css";

const FleetEnrollment = lazy(() => import("./fleet-enrollment").then(module => ({ default: module.FleetEnrollment })));
type Props = {
  snapshot: Snapshot;
  connection: HookConnection;
  open: (fields: Record<string, string | null>, trigger?: HTMLElement) => void;
};
type Selection = Props & { row: AuditRow };
const categories = ["All", "Missing hooks", "Orphans", "Needs review", "Covered", "Unverified", "Outside scope", "Repo unavailable"] as const;
const accessHelp: Record<AuditFailure, string> = {
  outside_scope: "This connection excludes the repository. To check its hooks, choose a Hookrelay connection that includes it.",
  repository_unavailable: "GitHub couldn't find this repository for the installed App. Check for a rename, transfer, or change in access.",
  denied: "Check the Hookrelay GitHub App's repository selection and webhook permissions.",
  unsupported: "Update the Hookrelay management service to support receiver audits.",
  rate_limited: "Wait for GitHub's request limit to reset before scanning again.",
  limited: "The scan reached a limit. Check the remaining hooks in GitHub.",
  unavailable: "Coverage is unverified. Check provider access and try again.",
};
function findingTone(finding: Finding): StatusTone {
  if (isAuditExclusion(finding) || finding === "subset") return "info";
  if (finding === "covered") return "success";
  return finding === "orphan" ? "danger" : "warning";
}
type Category = (typeof categories)[number];
function inCategory(row: AuditRow, category: Category) {
  if (category === "All") return true;
  if (category === "Outside scope") return row.failure === "outside_scope";
  if (category === "Repo unavailable") return row.failure === "repository_unavailable";
  if (category === "Unverified") return !!row.failure && !isAuditExclusion(row.failure);
  if (category === "Orphans") return row.findings.includes("orphan");
  const missing = row.findings.some(value => value === "missing" || value === "missing_hook" || value === "partial");
  if (category === "Missing hooks") return missing;
  if (row.findings.includes("orphan") || missing) return false;
  if (row.failure) return false;
  const covered = row.findings.every(value => value === "covered" || value === "subset");
  return category === (covered ? "Covered" : "Needs review");
}
function Install({ row, connection, snapshot, open, profile, cancel }: Selection & { profile: HookProfile; cancel: () => void }) {
  const workspaceId = snapshot.workspace.id;
  const [sinks, select] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const attempt = useRef<{ key: string; reviewId: string; expiresAt?: number } | null>(null);
  const report = row.report!;
  const existing = report.routes.find(route => route.profile === profile);
  const configuration = useQuery({
    queryKey: ["hooks", workspaceId, "setup-configuration", connection.id, connection.revision],
    queryFn: ({ signal }) => command<{ configuration: HookSetupConfiguration | null }>("hooks_setup_configuration",
      { workspaceId, connectionId: connection.id }, signal),
    retry: false,
  });
  const base = configuration.data?.configuration;
  if (configuration.error) return <HookError error={configuration.error} />;
  if (configuration.isPending) return <p role="status">Checking setup access...</p>;
  if (!base?.canCreate) return <p role="alert">Automatic installation is unavailable. Check provider setup and provisioning grants.</p>;
  if (base.authorityId !== report.authorityId || base.revision !== report.revision)
    return <p role="alert">Routing changed. Scan again before reviewing setup.</p>;
  async function review(trigger: HTMLButtonElement) {
    if (busy || !sinks.length) return;
    setBusy(true);
    setError(null);
    const input = {
      workspaceId, connectionId: connection.id, connectionRevision: connection.revision,
      repositoryId: row.id, repositoryRevision: row.revision, authorityId: report.authorityId,
      revision: report.revision, resourceId: existing?.resourceId ?? null,
      audit: { profile, repositoryId: report.repositoryId, nodeId: report.nodeId }, sinks,
    };
    const key = JSON.stringify(input);
    if (attempt.current?.key !== key || (attempt.current.expiresAt ?? Infinity) <= Date.now())
      attempt.current = { key, reviewId: crypto.randomUUID() };
    try {
      const result = await command<HookSetupReview>("hooks_reconciliation_plan",
        { ...input, reviewId: attempt.current.reviewId }, AbortSignal.timeout(HOOK_REQUEST_TIMEOUT_MS));
      attempt.current.expiresAt = Math.min(Date.parse(result.expiresAt), Date.parse(result.provider?.expiresAt ?? result.expiresAt));
      open({ setupReview: result.id }, trigger);
    } catch (error) { setError(error); } finally { setBusy(false); }
  }
  return <section className="audit-install" aria-label="Profile installation">
    <h3>{existing ? "Reinstall" : "Add"} {PROFILE_LABELS[profile]} for {row.fullName}</h3>
    <p className="hook-muted">{profileName(row.fullName, profile)} &middot; {PROFILE_EVENTS[profile].join(", ")}</p>
    <p>{existing ? "Use the same destinations as the saved route." : "Check who can see these notifications before sharing private activity or security alerts."}</p>
    <HookDestinations workspaceId={workspaceId} connectionId={connection.id} base={report}
      selected={sinks} onChange={select} disabled={busy} limit={HOOK_SETUP_DESTINATIONS} />
    {error ? <HookError error={error} /> : null}
    <div className="hook-actions">
      <Button variant="outline" disabled={busy} onClick={cancel}>Cancel</Button>
      <Button disabled={busy || !sinks.length} onClick={event => void review(event.currentTarget)}>{busy ? "Preparing review..." : "Review installation"}</Button>
    </div>
  </section>;
}

type Hook = NonNullable<AuditRow["report"]>["items"][number];

function Webhook({ item, settings }: { item: Hook; settings: string }) {
  return <div className="audit-webhook">
    <a href={settings + "/" + item.id} target="_blank" rel="noreferrer">Webhook #{item.id}</a>
    <span>{item.active ? "Active" : "Disabled"}</span>
    {item.target !== "matched" ? <span>{FINDING_LABELS[item.target]}</span> : null}
    {!item.valid ? <span>Configuration mismatch</span> : null}
    <span className="hook-muted">{item.events.join(", ")}</span>
  </div>;
}

function Findings(props: Selection) {
  const { row, open, snapshot } = props;
  const [profile, setProfile] = useState<HookProfile | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const profileButton = useRef<HTMLButtonElement | null>(null);
  const { report } = row;
  const write = snapshot.capabilities.includes(CAPABILITY.OPERATE) && snapshot.capabilities.includes(CAPABILITY.EDIT);
  const conflict = row.findings.some(f => ["orphan", "invalid", "duplicate", "mismatch"].includes(f));
  const allow = report && !row.failure && row.lifecycle === "active" && write && !conflict;
  const settings = "https://github.com/" + row.fullName + "/settings/hooks";
  const unmatched = row.linked.filter(name => !report?.routes.some(route => route.name === name));
  return <div className="audit-details">
    {row.failure ? <p>{accessHelp[row.failure]}</p> : null}
    {report ? <>
      <p className="hook-muted">GitHub repository #{report.repositoryId} &middot; Checked <HookTime value={report.observedAt} /></p>
      {report.items.filter(item => !item.resourceId).map(item =>
        <Webhook key={item.id} item={item} settings={settings} />)}
      {row.findings.includes("orphan") ? <p>Hookrelay has no route for the orphaned hooks. Check their IDs and ownership in GitHub before removing or replacing them.</p> : null}
      {report.routes.map(route => {
        const linked = row.linked.includes(route.name);
        const hooks = report.items.filter(h => h.resourceId === route.resourceId);
        return <section className="audit-route" aria-label={route.name} key={route.resourceId}>
          <h3>{route.profile ? PROFILE_LABELS[route.profile] : route.name}</h3>
          {route.profile ? <p className="hook-muted">{route.name}</p> : null}
          {hooks.map(item => <Webhook key={item.id} item={item} settings={settings} />)}
          {!hooks.length ? <p>{row.failure ? "GitHub hook unverified" : "No GitHub hook"}</p> : null}
          <p>{route.retired ? "Retired" : route.configured ? "Routing enabled" : "Routing disabled"} &middot; {linked ? "Linked in HQ" : "Unlinked in HQ"}</p>
          <div className="hook-actions">
            {!route.retired ? <>
              <Button variant="outline" onClick={() => open({ view: "deliveries", status: null, subscription: route.name })}>View deliveries</Button>
              <Button variant="outline" onClick={() => open({ policy: route.resourceId })}>{write ? "Edit routing" : "View routing"}</Button>
              {write ? <Button variant="outline" onClick={event => { trigger.current = event.currentTarget; setLink(route.name); }}>
                {linked ? "Edit repository links" : "Link repository"}
              </Button> : null}
            </> : null}
            {write ? <Button variant="outline" onClick={() => open({ lifecycle: "new", lifecycleResource: route.resourceId })}>Manage subscription</Button> : null}
          </div>
        </section>;
      })}
      {report.items.length === 0 && !row.failure ? <p>No GitHub webhooks point to this Hookrelay connection.</p> : null}
      {row.lifecycle === "archived" ? <p>Archived repositories cannot install new hooks.</p> :
        !row.failure && !write ? <p>Installing hooks requires editing and operations access.</p> :
        conflict && !row.failure ? <p>Resolve the flagged hooks before installing another profile.</p> : null}
      {allow ? <div className="hook-actions">
        {HANDOFF_PROFILES.map(p => {
          const route = report.routes.find(item => item.profile === p);
          if (route && (!route.automatic || !route.configured || route.retired || report.items.some(h => h.resourceId === route.resourceId))) return null;
          return <Button key={p} variant={profile === p ? "secondary" : "outline"} aria-expanded={profile === p}
            onClick={event => { profileButton.current = event.currentTarget; setProfile(profile === p ? null : p); }}>
            {route ? "Reinstall" : "Add"} {PROFILE_LABELS[p]}
          </Button>;
        })}
      </div> : null}
      {allow && profile ? <Install key={profile} {...props} profile={profile}
        cancel={() => { setProfile(null); profileButton.current?.focus(); }} /> : null}
    </> : null}
    {unmatched.length ? <p>{row.failure ? "HQ links to verify" : "HQ links without a route"} &middot; {unmatched.join(", ")}</p> : null}
    {link ? <ResourceRepositoriesEditor snapshot={snapshot} suggestedRepositoryId={row.id}
      reference={{ workspaceId: snapshot.workspace.id, kind: "hook", connectionId: props.connection.id, resourceKey: link }}
      returnFocus={trigger.current} onClose={() => setLink(null)} onSaved={() => setLink(null)} /> : null}
    {row.failure === "repository_unavailable"
      ? <a href={"https://github.com/" + row.fullName} target="_blank" rel="noreferrer">Check repository on GitHub</a>
      : <a href={settings} target="_blank" rel="noreferrer">GitHub webhook settings</a>}
  </div>;
}

export function HookAudit(props: Props) {
  const { snapshot, connection } = props;
  const workspaceId = snapshot.workspace.id;
  const [params] = useSearchParams();
  const [enroll, setEnroll] = useState(false);
  const enrollmentButton = useRef<HTMLButtonElement>(null);
  const canEnroll = snapshot.capabilities.includes(CAPABILITY.ADMIN) && snapshot.capabilities.includes(CAPABILITY.EDIT);
  const [scan, setScan] = useState(0);
  const [progress, setProgress] = useState<HookScan>();
  const [filter, setFilter] = useState<Category>("All");
  const [search, setSearch] = useState("");
  const [compare, setCompare] = useState(false);
  const query = useQuery({
    queryKey: ["hooks", workspaceId, "audit", connection.id, connection.revision, snapshot.principal.subject, snapshot.capabilities.join(","), scan],
    queryFn: ({ signal }) => {
      setProgress(undefined);
      return scanHooks(workspaceId, connection, signal, setProgress);
    },
    enabled: scan > 0, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, gcTime: 0,
  });
  const current = query.isFetching || query.isError ? progress : query.data;
  const processed = current?.items.length ?? 0;
  const throttled = current?.items.some(row => row.failure === "rate_limited");
  const complete = !query.isFetching && query.isSuccess && !throttled && processed === current?.total;
  const status = query.isError ? "Scan interrupted"
    : !query.isFetching ? (complete ? "Scan complete" : "Partial scan")
    : !current ? "Counting repositories..."
    : query.data ? "Refreshing results" : "Scanning repositories";
  // Keep expanded installation drafts mounted while refreshing the same scan
  const displayed = query.isFetching && query.data ? query.data : current;
  const rows = (displayed?.items ?? []).map(row => compare ? assessHooks(row, row.report, row.failure, [...HANDOFF_PROFILES]) : row);
  const matches = rows.filter(row => inCategory(row, filter) &&
    row.fullName.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b) => a.fullName.localeCompare(b.fullName));
  const filtered = matches.length !== rows.length;
  const denied = matches.filter(row => row.failure === "denied").length;
  const required = snapshot.repositories.filter(repo => repo.expectations.hooks === "required").length;
  const checked = rows.flatMap(row => row.report ? [row.report.observedAt] : []).sort().at(-1);
  const count = (value: Category) => rows.filter(row => inCategory(row, value)).length;
  return <section className="audit" aria-label="Hook coverage">
    <div className="hook-section-heading">
      <div><h2>Repository coverage</h2>
        <p>{snapshot.repositories.length} enrolled &middot; {required} require{required === 1 ? "s" : ""} hooks</p>
        {canEnroll ? <button className="audit-discover" ref={enrollmentButton} onClick={() => setEnroll(true)}>Discover repositories on GitHub</button> : null}
      </div>
      <Button disabled={query.isFetching} onClick={() => setScan(scan + 1)}>
        <ScanSearch aria-hidden="true" size={16} />{query.isFetching ? "Scanning..." : scan ? "Scan again" : "Scan repositories"}
      </Button>
    </div>
    {canEnroll && (enroll || params.has(FLEET_REVIEW_PARAM)) ? <Suspense fallback={<p role="status">Loading enrollment...</p>}>
      <FleetEnrollment snapshot={snapshot} initialReviewId={params.get(FLEET_REVIEW_PARAM)} returnFocus={enrollmentButton.current}
        onReview={id => { setEnroll(true); props.open({ [FLEET_REVIEW_PARAM]: id }); }}
        onClose={() => { setEnroll(false); if (params.has(FLEET_REVIEW_PARAM)) props.open({ [FLEET_REVIEW_PARAM]: null }); }} />
    </Suspense> : null}
    {!scan ? <p>Compare live GitHub hooks with Hookrelay routes and HQ links, including unmanaged and archived repositories. Scanning sends no pings.</p> : null}
    {scan ? <>
      <div className="audit-progress">
        <p role="status">
          <span>{status}{throttled ? " GitHub rate limit reached." : null}</span>
          {current ? <strong aria-hidden="true">{processed} of {current.total}</strong> : null}
        </p>
        {current && current.total > 0 ? <progress aria-label="Repositories scanned" max={current.total} value={processed}
          aria-valuetext={processed + " of " + current.total + " repositories scanned"} /> : null}
      </div>
      {query.error ? <HookError error={query.error} /> : null}
      <div className="audit-filters" role="group" aria-label="Filter coverage">
        {categories.map(value => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>
          <span>{value}</span><strong>{count(value)}</strong>
        </button>)}
      </div>
      <div className="audit-tools">
        <Input aria-label="Search audited repositories" placeholder="Search repositories" value={search} onChange={event => setSearch(event.target.value)} />
        <label><Checkbox checked={compare} onCheckedChange={value => setCompare(value === true)} /> Flag missing Activity, Stars, or Alerts</label>
      </div>
      {filtered || checked ? <p className="hook-muted">
        {filtered ? <>Showing {matches.length} of {rows.length} results</> : null}
        {filtered && checked ? " \u00b7 " : null}
        {checked ? <>Last checked <HookTime value={checked} /></> : null}
      </p> : null}
      {filter === "All" && denied > 0 ? <p className="audit-note">
        <TriangleAlert aria-hidden="true" size={16} />
        <span>Hookrelay was denied access to {denied} {denied === 1 ? "repository" : "repositories"}.{" "}
          <button type="button" onClick={() => setFilter("Unverified")}>Show unverified repositories</button>
        </span>
      </p> : null}
      {matches.map(row => <details className="audit-row" key={row.id}>
        <summary>
          <span><strong>{row.fullName}</strong><small>{row.lifecycle === "archived" ? "Archived \u00b7 " : ""}{row.expectation === "required" ? "Hooks required" : row.expectation === "unmanaged" ? "No requirement" : "Hooks optional"} &middot; {row.linked.length} linked {row.linked.length === 1 ? "subscription" : "subscriptions"}</small></span>
          <span className="audit-profiles">{HANDOFF_PROFILES.filter(p => row.installed.includes(p)).map(p => PROFILE_LABELS[p]).join(" \u00b7 ") || (isAuditExclusion(row.failure) ? "Not checked" : row.failure ? "Unknown" : "No active profiles")}</span>
          <span className="audit-badges">{row.findings.map(f => <StatusBadge key={f} tone={findingTone(f)}>{f === "subset" ? row.installed.length + " of " + HANDOFF_PROFILES.length + " profiles" : FINDING_LABELS[f]}</StatusBadge>)}</span>
          <ChevronDown aria-hidden="true" size={16} />
        </summary>
        <Findings key={JSON.stringify([row.revision, row.report?.nodeId, row.report?.repositoryId,
          row.report?.authorityId, row.report?.revision, row.report?.items, row.failure])} {...props} row={row} />
      </details>)}
      {complete && !matches.length ? <p>{rows.length ? "No repositories match this view." : "Enroll a repository to check its hooks."}</p> : null}
    </> : null}
  </section>;
}
