import { z } from "zod";
import { idSchema, workspaceInput, type Snapshot } from "./domain";
import {
  WORK_LIMITS,
  workItemUrl,
  failingWorkChecks,
  pendingWorkReview,
  type WorkEvidence,
  type PullWork,
} from "./repository-work";
import { isGitHubSource } from "./github-coverage";
import type { AttentionItem } from "./attention";

export const PULL_LIMITS = Object.freeze({
  PAGE: 10,
  APP_ROWS: 2,
  DISPLAY: 25,
  PAGES: 10,
  SCAN: WORK_LIMITS.READS_PER_WINDOW,
  RESPONSE_BYTES: 512 * 1024,
});
export const workspacePullsInput = workspaceInput
  .extend({
    after: z
      .object({ repositoryId: idSchema, sourceId: idSchema })
      .strict()
      .nullable()
      .default(null),
  })
  .strict();
export type PullCursor = z.infer<typeof workspacePullsInput>["after"];
export type PullSample = {
  repositoryId: string;
  sourceId: string;
  repositoryRevision: number;
  sourceRevision: number;
  observedAt: string;
  pulls: WorkEvidence["pulls"];
  triageKeys: Record<string, string>;
};
export type PullPage = { samples: PullSample[]; next: PullCursor };
export type PullTarget = {
  repository: Snapshot["repositories"][number];
  source: Snapshot["connections"][number];
};
export type FleetPull = PullTarget & {
  item: PullWork;
  sample: PullSample;
  stale: boolean;
};

export function pullInventory(
  snapshot: Snapshot,
  samples: PullSample[],
  now: number,
) {
  const sources = snapshot.connections
    .filter(isGitHubSource)
    .filter(
      (s) => s.enabled && s.credentialConfigured && s.github.configurationValid,
    );
  const targets: PullTarget[] = [];
  let active = 0;
  const missing = [];
  for (const repository of snapshot.repositories) {
    if (repository.lifecycle !== "active") continue;
    const matches = sources.filter((source) =>
      source.repositoryIds.includes(repository.id),
    );
    if (!matches.length) missing.push(repository);
    for (const source of matches) targets.push({ repository, source });
    active++;
  }
  const byPair = new Map(
    samples.map((s) => [s.repositoryId + ":" + s.sourceId, s]),
  );
  const rows = targets.map((target) => {
    const { repository, source } = target;
    const saved = byPair.get(repository.id + ":" + source.id);
    const sample =
      saved &&
      saved.repositoryRevision === repository.revision &&
      saved.sourceRevision === source.revision &&
      Date.parse(saved.observedAt) <= now
        ? saved
        : null;
    const stale =
      !!sample && Date.parse(sample.observedAt) + WORK_LIMITS.CACHE_MS <= now;
    return { ...target, sample, stale };
  });
  // Prefer the latest readable sample for overlapping enrollments
  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    if (row.sample?.pulls.state !== "observed") continue;
    const previous = latest.get(row.repository.id);
    if (
      !previous?.sample ||
      Date.parse(previous.sample.observedAt) < Date.parse(row.sample.observedAt)
    )
      latest.set(row.repository.id, row);
  }
  const pulls: FleetPull[] = [];
  for (const row of latest.values()) {
    const sample = row.sample!;
    for (const item of sample.pulls.records)
      pulls.push({ ...row, sample, item });
  }
  pulls.sort(
    (a, b) =>
      Number(a.stale) - Number(b.stale) ||
      Number(failingWorkChecks(b.item)) - Number(failingWorkChecks(a.item)) ||
      Number(pendingWorkReview(b.item)) - Number(pendingWorkReview(a.item)) ||
      a.item.createdAt.localeCompare(b.item.createdAt),
  );
  return {
    rows,
    missing,
    pulls,
    active,
    current: [...latest.values()].filter((r) => !r.stale).length,
  };
}

export function pullFinding(
  repository: Pick<PullTarget["repository"], "fullName" | "id" | "projectId">,
  source: Pick<PullTarget["source"], "name" | "id">,
  item: PullWork,
  observedAt: string,
): AttentionItem | null {
  const failing = failingWorkChecks(item);
  if (!failing && (!pendingWorkReview(item) || item.draft)) return null;
  return {
    id: "pr:" + repository.id + ":" + item.number + ":" + item.headSha,
    category: "problem",
    severity: "warning",
    title:
      "PR #" + item.number + (failing ? " checks failing" : " needs review"),
    reason: item.title,
    action: failing ? "Open PR checks" : "Review PR",
    href:
      workItemUrl(repository.fullName, "pull", item.number) +
      (failing ? "/checks" : ""),
    repositoryIds: [repository.id],
    projectIds: repository.projectId ? [repository.projectId] : [],
    connectionId: source.id,
    resourceKey: null,
    source: source.name,
    observedAt,
    expiresAt: new Date(
      Date.parse(observedAt) + WORK_LIMITS.CACHE_MS,
    ).toISOString(),
  };
}

export function pullAttention(pulls: FleetPull[]): AttentionItem[] {
  return pulls.flatMap(({ item, repository, source, sample, stale }) => {
    const finding =
      !stale && pullFinding(repository, source, item, sample.observedAt);
    return finding ? [finding] : [];
  });
}
