---
title: Releases and deployments
description: Compare a published version with the default branch and inspect recorded deployments.
---

# Releases and deployments

Open a repository's **Releases** section. In a project, choose a linked repository first. Read the release, branch comparison and deployments independently. Use the relevant provider or monitor to verify what is serving traffic.

## Read the evidence

| Panel | What you can verify |
| --- | --- |
| Latest published release | GitHub's selected stable release, publication time and resolved tag commit. **Open release** shows notes and assets. Drafts and prereleases are excluded. |
| Changes since release | The observed release commit versus the default-branch commit, linked by immutable SHAs. The branch may be ahead, behind, identical or diverged. Missing commits or a denied comparison leave the difference unknown. |
| GitHub deployment records | The five newest by creation time, with latest status, commit, environment and timestamps. Older failures can fall outside the sample. An empty list means GitHub returned no records. A missing status leaves the outcome unknown. |

## Access, freshness and recovery

Viewers can inspect an enrolled GitHub source. Check repository access, Contents read and, where required, Deployments read if evidence is unavailable. Deployment access and release access are evaluated independently.

**Observed** dates the collection start. Use **Refresh evidence** after the five-minute window or displayed provider cooldown. Concurrent readers share the enrolled pair's cache and lease. A later read can recover an interrupted attempt after its window. Changed credentials or revoked access invalidate earlier results. Removing enrollment clears its derived cache.

## Shared command and resource limits

Call `repository_releases` with `workspaceId`, `repositoryId` and `sourceId`. An uncached collection makes one fixed GraphQL query and at most one REST comparison, for two different resolved commits. Provider calls have body and deadline limits. Ten uncached contextual collections per minute share one credential budget across sources, repositories and workspaces. Other clients can also consume GitHub's quota. [Platform limits](cloudflare-capacity.md#cloudflare-free-plan-compatibility).

Restore identity, memberships, enrollment, migrations, the operation journal and independently stored credentials together. Restored evidence keeps its collection time. [Release evidence recovery](release.md#release-evidence-recovery).

## Provider contracts

GitHub defines the [repository](https://docs.github.com/en/graphql/reference/repos), [release](https://docs.github.com/en/graphql/reference/releases), [deployment](https://docs.github.com/en/graphql/reference/deployments) and [commit comparison](https://docs.github.com/en/rest/commits/commits#compare-two-commits) data. Check [GraphQL limits](https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api) and [REST limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) before increasing collection frequency.
