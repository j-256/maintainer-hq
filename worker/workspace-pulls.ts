import { CAPABILITY } from "../shared/domain";
import { githubConfigurationSchema } from "../shared/github";
import { WORK_LIMITS, workEvidenceSchema } from "../shared/repository-work";
import { attentionKey } from "../shared/triage";
import {
  pullFinding,
  PULL_LIMITS,
  workspacePullsInput,
  type PullPage,
  type PullSample,
} from "../shared/workspace-pulls";
import { DomainError } from "./errors";
import {
  githubCredentialDescriptors,
  githubCredentialCoversRepository,
} from "./github-credential-descriptors";
import { githubSourceCacheAuthority } from "./github-source-cache-authority";
import { assertGitHubAuthorityFence } from "./github-credential-resolver";
import { authorizeHooks, hookActorGuard } from "./hook-authority";
import type { WorkspaceService } from "./service";

type Cached = {
  id: string;
  project_id: string;
  source_name: string;
  full_name: string;
  revision: number;
  source_id: string;
  source_revision: number;
  credential_ref: string;
  configuration_json: string;
  identity: string;
  result_json: string;
};

// Only inspect enrolled cache rows. Loading a workspace never starts a GitHub collection
export async function workspacePulls(
  context: WorkspaceService,
  input: unknown,
): Promise<PullPage> {
  const { workspaceId, after } = workspacePullsInput.parse(input);
  const revision = await authorizeHooks(context, workspaceId);
  async function read() {
    const guard = hookActorGuard(
      context,
      workspaceId,
      CAPABILITY.READ,
      revision,
    );
    return (
      await context.db
        .prepare(
          `SELECT r.id,r.project_id,r.full_name,r.revision,s.name AS source_name,s.id AS source_id,s.revision AS source_revision,
      s.credential_ref,s.configuration_json,c.identity,c.result_json FROM github_work_cache c
      JOIN source_repositories sr ON sr.workspace_id=c.workspace_id AND sr.source_id=c.source_id AND sr.repository_id=c.repository_id
      JOIN repositories r ON r.workspace_id=c.workspace_id AND r.id=c.repository_id
      JOIN connections s ON s.workspace_id=c.workspace_id AND s.id=c.source_id
      WHERE c.workspace_id=? AND r.lifecycle='active' AND s.provider='github' AND s.enabled=1
      AND s.credential_ref IS NOT NULL AND c.result_json IS NOT NULL AND (r.id,s.id)>(?,?) AND ${guard.sql}
      ORDER BY r.id,s.id LIMIT ?`,
        )
        .bind(
          workspaceId,
          after?.repositoryId ?? "",
          after?.sourceId ?? "",
          ...guard.values,
          PULL_LIMITS.PAGE + 1,
        )
        .all<Cached>()
    ).results;
  }
  const initial = await read();
  const candidates = initial.slice(0, PULL_LIMITS.PAGE);
  const references = candidates.map((r) => r.credential_ref);
  const credentials = await githubCredentialDescriptors(
    context,
    workspaceId,
    references,
  );
  const samples: PullSample[] = [];
  const fences = [];
  // App authority requires several independent D1 checks for each enrolled repository
  let appRows = 0;
  const page: Cached[] = [];
  for (const row of candidates) {
    const credential = credentials.get(row.credential_ref);
    if (credential?.kind === "app" && ++appRows > PULL_LIMITS.APP_ROWS) break;
    page.push(row);
    if (
      !credential ||
      !githubCredentialCoversRepository(credential, row.full_name) ||
      !githubConfigurationSchema.safeParse(JSON.parse(row.configuration_json))
        .success
    )
      continue;
    const authority = await githubSourceCacheAuthority(
      context,
      workspaceId,
      revision,
      row,
      credential,
    );
    if (
      !authority ||
      row.identity !==
        JSON.stringify([
          row.full_name,
          row.revision,
          row.source_revision,
          authority.authorityIdentity,
        ])
    )
      continue;
    if (authority.fence) fences.push(authority.fence);
    const evidence = workEvidenceSchema.safeParse(JSON.parse(row.result_json));
    if (!evidence.success)
      throw new DomainError(
        "provider_unavailable",
        "Saved PR evidence is invalid. Refresh repository Work.",
        503,
      );
    const triageKeys: Record<string, string> = {};
    const { observedAt, pulls } = evidence.data;
    if (
      pulls.state === "observed" &&
      Date.parse(observedAt) <= context.now() &&
      Date.parse(observedAt) + WORK_LIMITS.CACHE_MS > context.now()
    ) {
      for (const item of pulls.records) {
        const finding = pullFinding(
          { id: row.id, fullName: row.full_name, projectId: row.project_id },
          { id: row.source_id, name: row.source_name },
          item,
          observedAt,
        );
        if (finding) triageKeys[item.number] = await attentionKey(finding);
      }
    }
    samples.push({
      triageKeys,
      repositoryId: row.id,
      sourceId: row.source_id,
      repositoryRevision: row.revision,
      sourceRevision: row.source_revision,
      observedAt,
      pulls,
    });
  }
  for (const fence of fences) await assertGitHubAuthorityFence(context, fence);
  const latest = await githubCredentialDescriptors(
    context,
    workspaceId,
    references,
  );
  if (
    references.some(
      (ref) =>
        (!latest.get(ref)?.available && credentials.get(ref)?.available) ||
        latest.get(ref)?.hash !== credentials.get(ref)?.hash,
    ) ||
    JSON.stringify(initial) !== JSON.stringify(await read()) ||
    revision !== (await authorizeHooks(context, workspaceId))
  )
    throw new DomainError(
      "conflict",
      "Repository access or evidence changed. Reload pull requests.",
      409,
    );
  const last = page.at(-1);
  const result = {
    samples,
    next:
      last && initial.length > page.length
        ? { repositoryId: last.id, sourceId: last.source_id }
        : null,
  };
  if (
    new TextEncoder().encode(JSON.stringify(result)).byteLength >
    PULL_LIMITS.RESPONSE_BYTES
  )
    throw new DomainError(
      "capacity",
      "Pull request samples exceed the workspace response limit. Open repository Work.",
      409,
    );
  return result;
}
