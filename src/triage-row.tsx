import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { attentionHref, type AttentionItem } from "../shared/attention";
import type { Snapshot } from "../shared/domain";
import { useDateTime } from "./date-time";
import type { useTriage } from "./use-triage";

type Props = { snapshot: Snapshot; triage: ReturnType<typeof useTriage> };
export function TriageRow({
  item,
  snapshot,
  triage,
  showRepository = true,
}: { item: AttentionItem; showRepository?: boolean } & Props) {
  const dates = useDateTime();
  const { mark, isNew, key } = triage.status(item);
  const workspaceId = snapshot.workspace.id;
  const action = (
    <>
      {item.action}
      <ArrowUpRight size={14} aria-hidden="true" />
    </>
  );
  const projects = snapshot.projects.filter((p) =>
    item.projectIds.includes(p.id),
  );
  const repos = snapshot.repositories.filter((r) =>
    item.repositoryIds.includes(r.id),
  );
  const context = (
    <>
      {" "}
      {repos.map((r) => (
        <Link
          key={r.id}
          to={attentionHref("/repositories/" + r.id, workspaceId)}
        >
          {r.fullName}
        </Link>
      ))}
      {item.resourceKey ? <span>{item.resourceKey}</span> : null}
      {!projects.length && !repos.length ? (
        <span>
          {item.resourceKey
            ? "Not linked to a project or repository"
            : "Connection-wide context"}
        </span>
      ) : null}
    </>
  );
  const projectLinks = projects.map((p) => (
    <Link key={p.id} to={attentionHref("/projects/" + p.id, workspaceId)}>
      {p.name}
      {p.importance !== "standard" ? " / " + p.importance + " importance" : ""}
    </Link>
  ));
  return (
    <div className="triage-entry" data-category={item.category}>
      <div className="triage-repo">
        {showRepository ? context : null}
        {!repos.length ? projectLinks : null}
      </div>
      <div className="triage-issue">
        {item.severity === "critical" ? <strong>Critical </strong> : null}
        <span>{item.title}</span>
        {isNew && !mark ? <span className="triage-new">New</span> : null}
        {mark ? (
          <span className="triage-mark">
            {mark.until
              ? "Snoozed until " + dates.dateTime(mark.until)
              : "Acknowledged"}
          </span>
        ) : null}
      </div>
      {item.href.startsWith("https://") ? (
        <a
          className="attention-action"
          href={item.href}
          target="_blank"
          rel="noreferrer"
          aria-label={item.action + " (opens in a new tab)"}
        >
          {action}
        </a>
      ) : (
        <Link className="attention-action" to={item.href}>
          {action}
        </Link>
      )}
      <details className="triage-details">
        <summary>
          <ChevronRight size={14} aria-hidden="true" />
          Details
          <span className="sr-only">
            {" "}
            for {repos.map((r) => r.fullName).join(", ")} {item.title}
          </span>
        </summary>
        <div>
          {repos.length ? projectLinks : null}
          <p>{item.reason}</p>
          <div>
            {item.source}{" "}
            {item.observedAt ? (
              <time
                dateTime={item.observedAt}
                title={dates.tooltip(item.observedAt)}
              >
                Observed {dates.dateTime(item.observedAt)}
              </time>
            ) : null}
          </div>
          {item.id.startsWith("visibility:") ? (
            <p>
              If GitHub is correct, choose Back to expectations in the review,
              update Expected visibility and save. This changes HQ only.
            </p>
          ) : null}
          {key && triage.canSave ? (
            <div className="triage-choices">
              {mark ? (
                <button
                  disabled={triage.busy}
                  onClick={() => triage.change({ action: "restore", key })}
                >
                  Restore
                </button>
              ) : (
                <>
                  <button
                    disabled={triage.busy}
                    onClick={() =>
                      triage.change({ action: "acknowledge", key })
                    }
                  >
                    Acknowledge
                  </button>
                  <button
                    disabled={triage.busy}
                    onClick={() => triage.change({ action: "snooze", key })}
                  >
                    Snooze for 24 hours
                  </button>
                </>
              )}
            </div>
          ) : null}
        </div>
      </details>
    </div>
  );
}

export function TriageGroup({
  items,
  snapshot,
  triage,
}: { items: AttentionItem[] } & Props) {
  const first = items[0];
  const repository = snapshot.repositories.find(
    (r) => r.id === first.repositoryIds[0],
  );
  const entries = items.map((item, index) => (
    <TriageRow
      key={item.id}
      item={item}
      showRepository={!index || !!first.coverageState}
      snapshot={snapshot}
      triage={triage}
    />
  ));
  return (
    <li className="attention-row" data-category={first.category}>
      {first.coverageState && items.length > 1 ? (
        <details className="triage-group">
          <summary>
            {items.length} {repository?.classification} repositories /{" "}
            {first.title} <span>{first.source}</span>
          </summary>
          <p>{first.reason}</p>
          <Link
            className="attention-action"
            to={attentionHref("/settings/github", snapshot.workspace.id, {
              coverage: first.coverageState,
            })}
          >
            Review all with this status <ArrowUpRight size={14} />
          </Link>
          {entries}
        </details>
      ) : (
        entries
      )}
    </li>
  );
}
