import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { GitPullRequest } from "lucide-react";
import type { Snapshot } from "../shared/domain";
import { attentionHref, ATTENTION_LIMITS } from "../shared/attention";
import {
  CHECK_LABELS,
  REVIEW_LABELS,
  WORK_FILTERS,
  filterWork,
  pendingWorkReview,
  workAgeDays,
  workItemUrl,
  workResultSchema,
  type WorkFilter,
} from "../shared/repository-work";
import { CONTEXT_READ_LABELS } from "../shared/github-context";
import { PULL_LIMITS, type PullTarget } from "../shared/workspace-pulls";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { command, RequestError } from "./lib/api";
import { useDateTime } from "./date-time";
import { usePulls } from "./use-pulls";
import "./pull-requests.css";

export default function PullRequests({ snapshot }: { snapshot: Snapshot }) {
  const [params, setParams] = useSearchParams();
  const [now, setNow] = useState(Date.now);
  const [notice, setNotice] = useState("");
  const [shown, setShown] = useState<number>(PULL_LIMITS.DISPLAY);
  const [running, setRunning] = useState(false);
  const scan = useRef<AbortController | null>(null);
  const dates = useDateTime();
  const workspaceId = snapshot.workspace.id;
  const { query, rows, missing, pulls, active, current, limited, more } =
    usePulls(snapshot, now);
  useEffect(() => {
    const timer = setInterval(
      () => setNow(Date.now()),
      ATTENTION_LIMITS.CLOCK_MS,
    );
    return () => {
      clearInterval(timer);
      scan.current?.abort();
    };
  }, []);
  const filter = params.get("filter") ?? "all";
  const search = params.get("q") ?? "";
  const matches = (s: string) =>
    s.toLowerCase().includes(search.trim().toLowerCase());
  const visible = pulls.filter((p) =>
    matches(p.repository.fullName + " #" + p.item.number + " " + p.item.title),
  );
  const groups = (Object.keys(WORK_FILTERS) as WorkFilter[]).map((key) => ({
    key,
    items: visible.filter(({ item }) => filterWork([item], key, now).length),
  }));
  const filtered = (groups.find((g) => g.key === filter) ?? groups[0]).items;
  const targets = rows
    .filter((r) => matches(r.repository.fullName))
    .sort(
      (a, b) =>
        (a.sample?.observedAt ?? "").localeCompare(
          b.sample?.observedAt ?? "",
        ) ||
        Number(a.repository.classification !== "maintained") -
          Number(b.repository.classification !== "maintained"),
    );
  const batch = targets
    .filter((t) => !t.sample || t.stale)
    .slice(0, PULL_LIMITS.SCAN);
  function change(key: string, value: string) {
    setShown(PULL_LIMITS.DISPLAY);
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: key === "q", preventScrollReset: true });
  }
  async function check(targets: PullTarget[]) {
    if (scan.current || !targets.length) return;
    const controller = new AbortController();
    scan.current = controller;
    setRunning(true);
    let complete = 0,
      unavailable = 0;
    let outcome = "";
    for (const { repository, source } of targets) {
      if (controller.signal.aborted) break;
      setNotice(
        "Checking " +
          repository.fullName +
          " (" +
          (complete + 1) +
          " of " +
          targets.length +
          ")",
      );
      try {
        const result = workResultSchema.parse(
          await command(
            "repository_work",
            { workspaceId, repositoryId: repository.id, sourceId: source.id },
            controller.signal,
          ),
        );
        if (
          result.state !== "ready" ||
          result.evidence?.pulls.state === "rate_limited"
        ) {
          outcome =
            "Paused at " +
            repository.fullName +
            " (" +
            (result.evidence?.pulls.state === "rate_limited"
              ? "Provider cooldown"
              : result.state.replaceAll("_", " ")) +
            "). " +
            (result.nextReadAt
              ? "Retry after " + dates.dateTime(result.nextReadAt) + "."
              : "Review the source in Work.");
          break;
        }
        complete++;
        if (result.evidence?.pulls.state !== "observed") unavailable++;
      } catch (error) {
        outcome =
          error instanceof RequestError
            ? error.message
            : "Read interrupted. Check saved results before retrying.";
        break;
      }
    }
    scan.current = null;
    setRunning(false);
    setNotice(
      (controller.signal.aborted ? "Stopped. " : "") +
        complete +
        " checked, " +
        unavailable +
        " unavailable. " +
        outcome,
    );
    setNow(Date.now());
    void query.refetch();
  }
  return (
    <section className="fleet-pulls">
      <div className="page-heading">
        <h1 className="page-title">
          <GitPullRequest aria-hidden="true" />
          Pull requests
        </h1>
        {running ? (
          <Button variant="outline" onClick={() => scan.current?.abort()}>
            Stop checking
          </Button>
        ) : (
          <Button
            disabled={
              !batch.length || query.isFetching || !!query.error || limited
            }
            onClick={() => void check(batch)}
          >
            Check {batch.length ? "next " + batch.length : "repositories"}
          </Button>
        )}
      </div>
      <p role="status">
        {query.isLoading
          ? "Reading saved samples..."
          : current +
            " of " +
            active +
            " active repositories have current PR samples."}{" "}
        {notice}
      </p>
      <p className="pull-note">
        Checks use the shared GitHub read budget. HQ samples recent and oldest
        open PRs. Results age after five minutes.
      </p>
      {query.error ? (
        <p role="alert">
          Saved samples could not be read.{" "}
          <Button onClick={() => void query.refetch()}>Retry</Button>
        </p>
      ) : null}
      {limited ? (
        <p>
          Partial results. Load the remaining saved samples before starting a
          batch.
        </p>
      ) : null}
      {limited ? (
        <Button disabled={query.isFetching} onClick={more}>
          Load more saved samples
        </Button>
      ) : null}
      <Input
        aria-label="Search pull requests"
        placeholder="Repository, PR number or title"
        value={search}
        onChange={(e) => change("q", e.target.value)}
      />
      <div
        className="pull-filters"
        role="group"
        aria-label="Pull request filters"
      >
        {groups.map(({ key, items }) => (
          <button
            key={key}
            aria-pressed={key === filter}
            onClick={() => change("filter", key)}
          >
            {WORK_FILTERS[key]} <strong>{items.length}</strong>
          </button>
        ))}
      </div>
      {filtered.length ? (
        <ul aria-label="Sampled pull requests">
          {filtered
            .slice(0, shown)
            .map(({ repository, source, item, sample, stale }) => {
              const url = workItemUrl(repository.fullName, "pull", item.number);
              return (
                <li key={repository.id + ":" + item.number}>
                  <div>
                    <Link
                      to={attentionHref(
                        "/repositories/" + repository.id,
                        workspaceId,
                        { section: "work", workSource: source.id },
                      )}
                    >
                      {repository.fullName}
                    </Link>{" "}
                    #{item.number} {item.draft ? "Draft" : ""}{" "}
                    {item.dependencyBot}{" "}
                    <span>{workAgeDays(item.createdAt, now)} days open</span>
                  </div>
                  <a
                    className="pull-title"
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {item.title}
                  </a>
                  <div>
                    {stale ? <strong>Last known</strong> : null}
                    <a href={url + "/checks"} target="_blank" rel="noreferrer">
                      {item.checks.status
                        ? CHECK_LABELS[item.checks.status]
                        : "Checks unknown"}
                    </a>
                    <span>
                      {pendingWorkReview(item)
                        ? "Review pending"
                        : item.review.decision
                          ? REVIEW_LABELS[item.review.decision]
                          : item.review.state === "observed"
                            ? "No decision"
                            : "Reviews unknown"}
                    </span>
                    <span>
                      {source.name} / {dates.dateTime(sample.observedAt)}
                    </span>
                  </div>
                </li>
              );
            })}
        </ul>
      ) : !query.isLoading && !query.error ? (
        <p>
          No matching PRs in saved samples. Check repository coverage below
          before ruling out open work.
        </p>
      ) : null}
      {filtered.length > shown ? (
        <Button
          variant="outline"
          onClick={() => setShown((n) => n + PULL_LIMITS.DISPLAY)}
        >
          Show more PRs ({shown} of {filtered.length})
        </Button>
      ) : null}
      <details>
        <summary>Repository coverage and individual checks</summary>
        <ul>
          {targets.map((row) => (
            <li key={row.repository.id + ":" + row.source.id}>
              <Link
                to={attentionHref(
                  "/repositories/" + row.repository.id,
                  workspaceId,
                  { section: "work", workSource: row.source.id },
                )}
              >
                {row.repository.fullName}
              </Link>
              {" / "}
              {row.source.name} /{" "}
              {row.sample
                ? (row.stale ? "Stale / " : "") +
                  CONTEXT_READ_LABELS[row.sample.pulls.state] +
                  (row.sample.pulls.total !== null
                    ? " / " +
                      row.sample.pulls.records.length +
                      " of " +
                      row.sample.pulls.total
                    : "") +
                  " / " +
                  dates.dateTime(row.sample.observedAt)
                : "No verified sample"}
              <Button
                variant="outline"
                size="sm"
                disabled={running}
                onClick={() => void check([row])}
              >
                Check {row.repository.fullName}
              </Button>
            </li>
          ))}
          {missing
            .filter((r) => matches(r.fullName))
            .map((r) => (
              <li key={r.id}>
                <Link
                  to={attentionHref("/settings/github", workspaceId, {
                    repository: r.id,
                  })}
                >
                  {r.fullName}
                </Link>{" "}
                / No enabled GitHub source with credentials
              </li>
            ))}
        </ul>
      </details>
    </section>
  );
}
