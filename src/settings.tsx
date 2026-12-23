import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  FileInput,
  FolderGit2,
  KeyRound,
  Laptop,
  Monitor,
  Settings2,
  UserRound,
  Users,
  Webhook,
} from "lucide-react";
import { CAPABILITY, type Snapshot } from "../shared/domain";
import type { PreferenceRecord } from "../shared/preferences";
import { SETTINGS_SECTIONS } from "../shared/settings-navigation";
import { Button } from "./components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { alertRegistrationReturn } from "./github-alert-access-route";
import "./settings.css";

const MembershipSettings = lazy(() =>
  import("./membership").then((module) => ({
    default: module.MembershipSettings,
  })),
);
const AutomationSettings = lazy(() =>
  import("./automation").then((module) => ({
    default: module.AutomationSettings,
  })),
);
const GitHubSources = lazy(() =>
  import("./github-sources").then((module) => ({
    default: module.GitHubSources,
  })),
);
const SourceSettings = lazy(() =>
  import("./sources").then((module) => ({ default: module.SourceSettings })),
);
const ImportSettings = lazy(() =>
  import("./import").then((module) => ({ default: module.ImportSettings })),
);
const PreferenceSummary = lazy(() =>
  import("./preferences").then((module) => ({
    default: module.PreferenceSummary,
  })),
);
const PreferenceSettings = lazy(() =>
  import("./preferences").then((module) => ({
    default: module.PreferenceSettings,
  })),
);
const TASK_ICONS = {
  members: Users,
  automation: Bot,
  github: FolderGit2,
  publishers: Laptop,
  import: FileInput,
};
const TASKS = SETTINGS_SECTIONS.filter(
  (section) => section.id !== "preferences",
);
const GROUPS = [...new Set(TASKS.map((section) => section.group))];
const GROUP_LABELS = {
  "Workspace access": "Access",
  "Evidence sources": "Sources",
  "Workspace data": "Data",
};

function SettingsHome({ snapshot }: { snapshot: Snapshot }) {
  const suffix = "?workspace=" + encodeURIComponent(snapshot.workspace.id);
  const location = useLocation();
  const callback = new URLSearchParams(location.search);
  const callbackOutcome = callback.get("githubAppOutcome");
  const callbackWorkspace =
    callback.get("githubAppWorkspace") ?? snapshot.workspace.id;
  const callbackAttempt = callback.get("githubAppAttempt");
  let accountOwner: string | null = null;
  if (callbackOutcome && callbackAttempt) {
    try {
      accountOwner = sessionStorage.getItem(
        "hq.account.registration." + callbackWorkspace + "." + callbackAttempt,
      );
    } catch {
      accountOwner = null;
    }
  }
  const accountReturn =
    accountOwner && callbackAttempt
      ? "/overview?" +
        new URLSearchParams({
          workspace: callbackWorkspace,
          connect: "1",
          owner: accountOwner,
          githubAppAttempt: callbackAttempt,
        })
      : null;
  const alertReturn =
    callbackOutcome &&
    alertRegistrationReturn(callbackWorkspace, callbackAttempt);
  const callbackQuery = new URLSearchParams({
    workspace: callbackWorkspace,
    view: "authentication",
  });
  if (callbackAttempt) callbackQuery.set("githubAppAttempt", callbackAttempt);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1 className="page-title">
            <Settings2 size={26} aria-hidden="true" />
            Settings
          </h1>
        </div>
      </div>
      {callbackOutcome ? (
        <section
          className="settings-card"
          aria-label="GitHub App registration return"
        >
          <h2>GitHub App registration</h2>
          <p>
            GitHub registration returned to HQ. Inspect the saved attempt for
            its verified status before linking access or supplying recovery
            material.
          </p>
          <Link
            className="quiet-link"
            to={
              accountReturn ||
              alertReturn ||
              "/settings/github?" + callbackQuery.toString()
            }
          >
            {accountReturn
              ? "Resume GitHub import"
              : alertReturn
                ? "Resume alert access setup"
                : "Inspect App registration"}
          </Link>
        </section>
      ) : null}
      <div className="settings-index">
        {GROUPS.map((group) => (
          <section className="settings-group" key={group}>
            <h2>{GROUP_LABELS[group]}</h2>
            <ul>
              {TASKS.filter((section) => section.group === group).map(
                (section) => {
                  const Icon = TASK_ICONS[section.id];
                  return (
                    <li key={section.id}>
                      <Link to={"/settings/" + section.id + suffix}>
                        <Icon size={20} aria-hidden="true" />
                        <span>
                          <strong>{section.label}</strong>
                          {section.id === "publishers" ? (
                            <span>Checkout reports from your machines</span>
                          ) : null}
                        </span>
                        <ArrowRight size={17} aria-hidden="true" />
                      </Link>
                    </li>
                  );
                },
              )}
            </ul>
          </section>
        ))}
        <PreferenceSummary workspaceId={snapshot.workspace.id} />
      </div>
      <section
        className="settings-provider-links"
        aria-labelledby="provider-settings-title"
      >
        <h2 id="provider-settings-title">Provider connections</h2>
        <div>
          <Link to={"/hooks" + suffix}>
            <Webhook size={17} aria-hidden="true" />
            Hooks
          </Link>
          <Link to={"/monitoring" + suffix}>
            <Monitor size={17} aria-hidden="true" />
            Monitoring
          </Link>
          <Link
            to={
              "/secrets" +
              suffix +
              (snapshot.capabilities.includes(CAPABILITY.ADMIN)
                ? "&view=providers"
                : "")
            }
          >
            <KeyRound size={17} aria-hidden="true" />
            Secrets
          </Link>
        </div>
      </section>
      <Disclosure
        className="settings-access-summary"
        title="Your account"
        meta={snapshot.workspace.role}
        icon={UserRound}
      >
        <dl>
          <div>
            <dt>Workspace</dt>
            <dd>{snapshot.workspace.name}</dd>
          </div>
          <div>
            <dt>Signed in as</dt>
            <dd>{snapshot.principal.displayName}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{snapshot.workspace.role}</dd>
          </div>
        </dl>
      </Disclosure>
    </>
  );
}

function SettingsTask({
  snapshot,
  children,
}: {
  snapshot: Snapshot;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const location = useLocation();
  useEffect(() => {
    const heading = root.current?.querySelector("h1");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
  }, [location.pathname, snapshot.workspace.id]);
  return (
    <div className="settings-task" ref={root}>
      <Link
        className="quiet-link settings-back"
        to={"/settings?workspace=" + encodeURIComponent(snapshot.workspace.id)}
      >
        <ArrowLeft size={16} aria-hidden="true" />
        All settings
      </Link>
      {children}
    </div>
  );
}

export function SettingsView({
  snapshot,
  record,
  onSaved,
}: {
  snapshot: Snapshot;
  record: PreferenceRecord;
  onSaved: (record: PreferenceRecord) => void;
}) {
  return (
    <Suspense fallback={<p role="status">Opening settings...</p>}>
      <Routes>
        <Route index element={<SettingsHome snapshot={snapshot} />} />
        <Route
          path="members"
          element={
            <SettingsTask snapshot={snapshot}>
              <MembershipSettings
                key={snapshot.workspace.id}
                snapshot={snapshot}
              />
            </SettingsTask>
          }
        />
        <Route
          path="automation"
          element={
            <SettingsTask snapshot={snapshot}>
              <AutomationSettings
                key={snapshot.workspace.id}
                snapshot={snapshot}
              />
            </SettingsTask>
          }
        />
        <Route
          path="github"
          element={
            <SettingsTask snapshot={snapshot}>
              <GitHubSources key={snapshot.workspace.id} snapshot={snapshot} />
            </SettingsTask>
          }
        />
        <Route
          path="publishers"
          element={
            <SettingsTask snapshot={snapshot}>
              <SourceSettings key={snapshot.workspace.id} snapshot={snapshot} />
            </SettingsTask>
          }
        />
        <Route
          path="import"
          element={
            <SettingsTask snapshot={snapshot}>
              <ImportSettings key={snapshot.workspace.id} snapshot={snapshot} />
            </SettingsTask>
          }
        />
        <Route
          path="preferences"
          element={
            <PreferenceSettings
              key={snapshot.principal.subject}
              snapshot={snapshot}
              record={record}
              onSaved={onSaved}
            />
          }
        />
        <Route
          path="*"
          element={
            <SettingsTask snapshot={snapshot}>
              <section className="settings-card navigation-recovery">
                <h1>Page not found</h1>
                <p>This settings page is not available.</p>
                <Button asChild>
                  <Link
                    to={
                      "/settings?workspace=" +
                      encodeURIComponent(snapshot.workspace.id)
                    }
                  >
                    Open settings
                  </Link>
                </Button>
              </section>
            </SettingsTask>
          }
        />
      </Routes>
    </Suspense>
  );
}
