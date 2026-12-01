import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Repository } from "../shared/domain";
import {
  githubRefreshActive,
  type GitHubRefresh,
  type GitHubSource,
} from "../shared/github";
import {
  GITHUB_CHECK_LABELS,
  GITHUB_SECURITY_KEYS,
  type GitHubCheck,
} from "../shared/github-evidence";
import { Button } from "./components/ui/button";
import { command } from "./lib/api";

const RECEIPT_POLL_MS = 3000;
const READ_LABELS: Record<GitHubCheck["state"], string> = {
  observed: "Read",
  unobserved: "Not read",
  unavailable: "Unavailable",
  error: "Read failed",
  limited: "Limit reached",
  rate_limited: "Rate limited",
};

export function GitHubAlertResults({
  workspaceId,
  source,
  refreshId,
  repositories,
}: {
  workspaceId: string;
  source: GitHubSource;
  refreshId: string;
  repositories: Repository[];
}) {
  const client = useQueryClient();
  const result = useQuery({
    queryKey: ["github-refresh", workspaceId, source.id, refreshId],
    queryFn: ({ signal }) =>
      command<GitHubRefresh>(
        "github_refresh_get",
        { workspaceId, sourceId: source.id, refreshId },
        signal,
      ),
    refetchInterval: (query) =>
      query.state.data && githubRefreshActive(query.state.data.status)
        ? RECEIPT_POLL_MS
        : false,
    retry: false,
  });
  const receipt = result.data;
  const current = receipt?.sourceRevision === source.revision;
  const completed = receipt && !githubRefreshActive(receipt.status);
  useEffect(() => {
    if (!completed) return;
    void client.invalidateQueries({ queryKey: ["workspace", workspaceId] });
    void client.invalidateQueries({
      queryKey: ["github-coverage", workspaceId],
    });
  }, [client, completed, workspaceId]);
  return (
    <section className="github-app-form" aria-label="Alert access results">
      <h3>Alert access results</h3>
      {result.isPending ? (
        <p role="status">Loading refresh results...</p>
      ) : null}
      {result.error ? (
        <p role="alert">
          {result.error.message}{" "}
          <Button variant="outline" onClick={() => void result.refetch()}>
            Retry results
          </Button>
        </p>
      ) : null}
      {receipt && !current ? (
        <p role="alert">
          This refresh used older connection settings. Start a fresh read to
          verify access.
        </p>
      ) : null}
      {receipt && current ? (
        <>
          <p role="status">
            {completed
              ? receipt.summary
              : `Checking repositories (${receipt.finished} of ${receipt.total} complete)...`}
          </p>
          {repositories.map((repository) => {
            const item = receipt.items?.find(
              (row) =>
                row.repositoryId === repository.id &&
                row.fullName.toLowerCase() ===
                  repository.fullName.toLowerCase(),
            );
            return (
              <article
                key={repository.id}
                className="github-result"
                aria-label={repository.fullName}
              >
                <h4>{repository.fullName}</h4>
                <dl className="github-checks">
                  {GITHUB_SECURITY_KEYS.map((key) => {
                    const check = item?.evidence?.checks.find(
                      (check) => check.key === key,
                    );
                    return (
                      <div key={key}>
                        <dt>{GITHUB_CHECK_LABELS[key]}</dt>
                        <dd>
                          {check
                            ? READ_LABELS[check.state]
                            : completed
                              ? "Not read"
                              : "Awaiting result"}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </article>
            );
          })}
        </>
      ) : null}
    </section>
  );
}
