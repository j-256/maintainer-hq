import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  FolderGit2,
  FolderKanban,
  GitPullRequest,
  KeyRound,
  LayoutDashboard,
  Menu,
  Monitor,
  Moon,
  PackageCheck,
  Settings2,
  Search,
  Sun,
  Webhook,
} from "lucide-react";
import type { Workspace, Snapshot } from "../shared/domain";
import { DOCUMENTATION_ORIGIN } from "../shared/documentation";
import { Button } from "./components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./components/ui/select";
import { workspaceDestination } from "./lib/navigation";
import { SignOut } from "./sign-out";
import "./workspace-search.css";

const WorkspaceSearch = lazy(() => import("./workspace-search"));

const NAVIGATION = [
  { path: "/overview", label: "Overview", Icon: LayoutDashboard },
  { path: "/pulls", label: "Pull requests", Icon: GitPullRequest },
  { path: "/activity", label: "Activity", Icon: Activity },
  { path: "/projects", label: "Projects", Icon: FolderKanban },
  { path: "/repositories", label: "Repositories", Icon: FolderGit2 },
  { path: "/dependencies", label: "Dependencies", Icon: PackageCheck },
  { path: "/hooks", label: "Hooks", Icon: Webhook },
  { path: "/monitoring", label: "Monitoring", Icon: Monitor },
  { path: "/secrets", label: "Secrets", Icon: KeyRound },
  { path: "/settings", label: "Settings", Icon: Settings2 },
];

type NavigationProps = {
  snapshot?: Snapshot;
  workspaceId: string | undefined;
  workspaces: Workspace[];
  loading: boolean;
  displayName: string;
  role: string;
  dark: boolean;
  toggleTheme: () => void;
  canSignOut: boolean;
};

function Brand({ suffix }: { suffix: string }) {
  return (
    <NavLink to={"/overview" + suffix} className="brand">
      <span className="brand-symbol" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      <span>
        maintainer<span className="brand-hq">hq</span>
      </span>
    </NavLink>
  );
}

function NavigationLinks({
  suffix,
  onNavigate,
}: {
  suffix: string;
  onNavigate?: () => void;
}) {
  return (
    <nav className="workspace-navigation" aria-label="Main navigation">
      {NAVIGATION.map(({ path, label, Icon }) => (
        <NavLink key={path} to={path + suffix} onClick={onNavigate}>
          <Icon size={17} aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function WorkspacePicker({
  workspaceId,
  workspaces,
  loading,
  onChange,
}: Pick<NavigationProps, "workspaceId" | "workspaces" | "loading"> & {
  onChange: (id: string) => void;
}) {
  return (
    <div className="workspace-picker">
      <div className="workspace-avatar" aria-hidden="true">
        {
          (workspaces.find((workspace) => workspace.id === workspaceId)?.name ??
            "W")[0]
        }
      </div>
      <Select
        value={workspaceId ?? ""}
        onValueChange={onChange}
        disabled={loading || !workspaces.length}
      >
        <SelectTrigger aria-label="Workspace">
          <SelectValue
            placeholder={loading ? "Loading workspace..." : "Choose workspace"}
          />
        </SelectTrigger>
        <SelectContent>
          {workspaces.map((workspace) => (
            <SelectItem key={workspace.id} value={workspace.id}>
              {workspace.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ThemeToggle({
  dark,
  toggleTheme,
}: Pick<NavigationProps, "dark" | "toggleTheme">) {
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </Button>
  );
}

function Account({
  displayName,
  role,
  dark,
  toggleTheme,
  canSignOut,
}: Pick<
  NavigationProps,
  "displayName" | "role" | "dark" | "toggleTheme" | "canSignOut"
>) {
  return (
    <div className="account-controls">
      <div className="profile">
        <div className="profile-avatar" aria-hidden="true">
          {displayName[0]}
        </div>
        <div>
          <strong>{displayName}</strong>
          <span>{role}</span>
        </div>
        <ThemeToggle dark={dark} toggleTheme={toggleTheme} />
      </div>
      {canSignOut ? <SignOut displayName={displayName} /> : null}
    </div>
  );
}

function DocumentationLink() {
  return (
    <a
      className="build-label"
      href={DOCUMENTATION_ORIGIN + "/"}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Documentation (opens in a new tab)"
    >
      <BookOpen size={15} />
      <span>Documentation</span>
      <ArrowUpRight size={14} />
    </a>
  );
}

export function WorkspaceNavigation(props: NavigationProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        !event.altKey &&
        !event.shiftKey &&
        !document.querySelector('[role="dialog"],[role="alertdialog"]') &&
        props.snapshot
      ) {
        event.preventDefault();
        setSearching(true);
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [props.snapshot]);
  const navigating = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const suffix = props.workspaceId
    ? "?workspace=" + encodeURIComponent(props.workspaceId)
    : "";
  function changeWorkspace(id: string) {
    if (id === props.workspaceId) return;
    navigating.current = open;
    setOpen(false);
    void navigate(workspaceDestination(location.pathname, id));
  }
  return (
    <>
      {searching && props.snapshot ? (
        <Suspense fallback={<span role="status">Opening search...</span>}>
          <WorkspaceSearch
            key={props.workspaceId}
            snapshot={props.snapshot}
            close={() => setSearching(false)}
          />
        </Suspense>
      ) : null}
      <aside className="sidebar" aria-label="Workspace navigation and account">
        <Brand suffix={suffix} />
        <WorkspacePicker {...props} onChange={changeWorkspace} />
        <Button
          variant="outline"
          className="workspace-search-button"
          disabled={!props.snapshot}
          onClick={() => setSearching(true)}
          aria-keyshortcuts="Meta+k Control+k"
        >
          <Search size={16} />
          Search<span className="sr-only"> workspace</span>{" "}
          <kbd aria-hidden="true">Ctrl / &#8984; K</kbd>
        </Button>
        <NavigationLinks suffix={suffix} />
        <div className="sidebar-bottom">
          <DocumentationLink />
          <Account {...props} />
        </div>
      </aside>
      <aside
        className="mobile-navigation"
        aria-label="Mobile workspace navigation"
      >
        <Brand suffix={suffix} />
        <div className="mobile-navigation-actions">
          <Button
            variant="ghost"
            size="icon"
            disabled={!props.snapshot}
            aria-label="Search workspace"
            onClick={() => setSearching(true)}
          >
            <Search size={18} />
          </Button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button ref={trigger} variant="outline">
                <Menu size={18} />
                <span className="mobile-menu-label">Menu</span>
              </Button>
            </DialogTrigger>
            <DialogContent
              className="navigation-dialog"
              onCloseAutoFocus={(event) => {
                if (
                  navigating.current ||
                  !trigger.current?.getClientRects().length
                ) {
                  event.preventDefault();
                  document.getElementById("main-content")?.focus();
                }
                navigating.current = false;
              }}
            >
              <DialogHeader>
                <DialogTitle>Workspace menu</DialogTitle>
                <DialogDescription>
                  Switch workspace or open an app section.
                </DialogDescription>
              </DialogHeader>
              <WorkspacePicker {...props} onChange={changeWorkspace} />
              <NavigationLinks
                suffix={suffix}
                onNavigate={() => {
                  navigating.current = true;
                  setOpen(false);
                }}
              />
              <DocumentationLink />
              <Account {...props} />
            </DialogContent>
          </Dialog>
        </div>
      </aside>
    </>
  );
}
