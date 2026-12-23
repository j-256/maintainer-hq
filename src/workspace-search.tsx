import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import {
  CAPABILITY,
  type Project,
  type Repository,
  type Snapshot,
} from "../shared/domain";
import { attentionHref } from "../shared/attention";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./components/ui/dialog";
import { Input } from "./components/ui/input";
import { command } from "./lib/api";

const RESULT_LIMIT = 40;

export default function WorkspaceSearch({
  snapshot,
  close,
}: {
  snapshot: Snapshot;
  close: () => void;
}) {
  const workspaceId = snapshot.workspace.id;
  const [text, setText] = useState("");
  const [index, setIndex] = useState(0);
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [opener] = useState(() => document.activeElement);
  const list = useRef<HTMLDivElement>(null);
  const query = useQuery({
    queryKey: ["workspace-search", workspaceId, snapshot.principal.subject],
    queryFn: async ({ signal }) => {
      const [projects, repositories] = await Promise.all([
        command<Project[]>("projects_list", { workspaceId }, signal),
        command<Repository[]>("repositories_list", { workspaceId }, signal),
      ]);
      return { projects, repositories };
    },
    gcTime: 0,
    retry: false,
  });
  function task(
    label: string,
    path: string,
    params: Record<string, string> = {},
    keywords = "",
  ) {
    return {
      label,
      href: attentionHref(path, workspaceId, params),
      keywords,
      kind: "Task",
    };
  }
  const tasks = [
    task("What needs attention", "/overview", {}, "problems inbox triage"),
    task("New since last visit", "/overview", { triage: "new" }),
    task("Aging pull requests", "/pulls", { filter: "aging" }, "old PRs"),
    task(
      "Failing pull request checks",
      "/pulls",
      { filter: "failing" },
      "CI PR",
    ),
    task("Pending PR reviews", "/pulls", { filter: "review" }),
    task(
      "Dependency bot PRs",
      "/pulls",
      { filter: "dependencies" },
      "dependabot renovate",
    ),
    task("Maintained repositories needing attention", "/repositories", {
      classification: "maintained",
      filter: "attention",
      sort: "attention",
    }),
    task(
      "Review GitHub access gaps",
      "/settings/github",
      { coverage: "unavailable" },
      "coverage security scanners",
    ),
    task("Dependabot schedules", "/dependencies", { view: "schedules" }),
    task("Inspect dependency overrides", "/dependencies"),
    task(
      "Monitor endpoints and incidents",
      "/monitoring",
      {},
      "monitoring setup connect endpoint monitor add target url health uptime",
    ),
    task("Inspect webhook deliveries", "/hooks"),
    task(
      "Saved and snoozed findings",
      "/overview",
      { triage: "saved" },
      "acknowledged",
    ),

    task("Search activity and goals", "/activity"),
    task("Manage secrets", "/secrets"),
  ];
  if (snapshot.capabilities.includes(CAPABILITY.EDIT))
    tasks.push(
      task(
        "Set repository expectations",
        "/repositories",
        { dialog: "expectations" },
        "bulk CI security",
      ),
    );
  if (
    snapshot.capabilities.includes(CAPABILITY.ADMIN) &&
    snapshot.capabilities.includes(CAPABILITY.EDIT)
  )
    tasks.push(
      task(
        "Review enrollment",
        "/overview",
        { enroll: "1" },
        "add discover GitHub repository",
      ),
      task(
        "Connect GitHub",
        "/overview",
        { connect: "1" },
        "import all repositories account organization",
      ),
    );
  const needle = text.toLowerCase().trim();
  const resources = query.error
    ? []
    : [
        ...(query.data?.repositories ?? []).map((r) => ({
          label: r.fullName,
          kind: r.lifecycle === "archived" ? "Archived repo" : "Repository",
          keywords: r.description,
          href: attentionHref("/repositories/" + r.id, workspaceId),
        })),
        ...(query.data?.projects ?? []).map((p) => ({
          label: p.name,
          kind: "Project",
          keywords: p.description,
          href: attentionHref("/projects/" + p.id, workspaceId),
        })),
      ];
  const matches = [...tasks, ...resources].filter((r) =>
    (r.label + " " + r.keywords).toLowerCase().includes(needle),
  );
  const rank = (label: string) =>
    label.toLowerCase() === needle
      ? 0
      : label.toLowerCase().includes(needle)
        ? 1
        : 2;
  if (needle) matches.sort((a, b) => rank(a.label) - rank(b.label));
  const rows = matches.slice(0, RESULT_LIMIT);
  const active = Math.max(0, Math.min(index, rows.length - 1));
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, text]);
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <DialogContent
        className="workspace-search"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (opener instanceof HTMLElement) opener.focus();
        }}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          input.current?.focus();
        }}
      >
        <DialogTitle>Search workspace</DialogTitle>
        <DialogDescription>
          Find a repository, project, or task in {snapshot.workspace.name}.
        </DialogDescription>
        <Input
          ref={input}
          role="combobox"
          aria-label="Search workspace"
          aria-expanded
          aria-autocomplete="list"
          aria-controls="workspace-options"
          aria-activedescendant={
            rows.length ? "workspace-option-" + active : undefined
          }
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !rows.length) return;
            if (e.key === "Enter") {
              e.preventDefault();
              close();
              void navigate(rows[active].href);
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setIndex(
                (active + (e.key === "ArrowDown" ? 1 : -1) + rows.length) %
                  rows.length,
              );
            }
          }}
        />
        {query.error ? (
          <p role="alert">
            Could not load projects or repositories.{" "}
            <button onClick={() => void query.refetch()}>Retry</button>
          </p>
        ) : null}
        <div
          role="listbox"
          aria-label="Workspace results"
          ref={list}
          id="workspace-options"
        >
          {rows.map(({ label, kind, href }, i) => (
            <Link
              key={href}
              role="option"
              id={"workspace-option-" + i}
              aria-selected={active === i}
              tabIndex={-1}
              to={href}
              onClick={close}
            >
              {label}
              <span>{kind}</span>
            </Link>
          ))}
        </div>
        <p role="status">
          {query.isPending
            ? "Loading repositories and projects..."
            : !matches.length
              ? "No matches. Try a shorter search."
              : matches.length > rows.length
                ? "Showing " +
                  RESULT_LIMIT +
                  " of " +
                  matches.length +
                  ". Refine your search."
                : "Use arrows to select and Enter to open."}
        </p>
      </DialogContent>
    </Dialog>
  );
}
