import { useInfiniteQuery } from "@tanstack/react-query";
import type { Snapshot } from "../shared/domain";
import {
  PULL_LIMITS,
  pullInventory,
  type PullCursor,
  type PullPage,
  type PullSample,
} from "../shared/workspace-pulls";
import { command } from "./lib/api";
import { COORDINATED_QUERY_OPTIONS } from "./lib/workspace-query-refresh";

export function usePulls(snapshot: Snapshot, now: number) {
  const workspaceId = snapshot.workspace.id;
  const query = useInfiniteQuery({
    queryKey: ["workspace-pulls", workspaceId, snapshot.principal.subject],
    initialPageParam: null as PullCursor,
    getNextPageParam: (page: PullPage) => page.next,
    queryFn: async ({ signal, pageParam }): Promise<PullPage> => {
      const samples: PullSample[] = [];
      let after: PullCursor = pageParam;
      for (let page = 0; page < PULL_LIMITS.PAGES; page++) {
        const batch: PullPage = await command<PullPage>(
          "workspace_pulls",
          { workspaceId, after },
          signal,
        );
        samples.push(...batch.samples);
        after = batch.next;
        if (!after) break;
      }
      return { samples, next: after };
    },
    enabled: snapshot.connections.some(
      (c) => c.provider === "github" && c.enabled,
    ),
    retry: false,
    ...COORDINATED_QUERY_OPTIONS,
  });
  const samples = query.error
    ? []
    : (query.data?.pages.flatMap((page) => page.samples) ?? []);
  return {
    ...pullInventory(snapshot, samples, now),
    query,
    limited: query.hasNextPage,
    more: () => void query.fetchNextPage(),
  };
}
