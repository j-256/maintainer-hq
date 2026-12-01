---
title: Pull requests and issues
description: Find requested reviews, failing PR checks, dependency updates and aging issues.
---

# Pull requests and issues

Open **Work** in a repository. Select a PR or issue title to open its discussion on GitHub, a head commit to inspect its code, or a check to open the PR's Checks tab. **All pull requests on GitHub** opens the full list.

## Find the next thing to review

HQ samples the ten most recently updated and ten oldest open PRs, removing duplicates. Filter and page within that sample. Open PR and issue totals come from GitHub independently. The issue sample contains the ten oldest open issues and excludes PRs. Disabled Issues is labeled separately.

| Filter | What qualifies |
| --- | --- |
| Pending review | GitHub requires review or reports an outstanding request. An approved PR can still have a request. Drafts are labeled. |
| Failing checks | A failed or errored rollup for the exact observed head. Pending, expected and absent checks stay distinct. Passing head checks alone cannot establish merge readiness. |
| Dependency bots | A GitHub Bot with the exact Dependabot or Renovate identity. Human-authored updates and other bots fall outside the filter. |
| Aging work | Open for at least 30 days. Check the separate last-update date for recent activity. |

## Access and freshness

Workspace viewers can use an enrolled GitHub read source. PRs, issues, reviews and checks each retain their own coverage. Check the source's repository visibility and Pull requests, Issues and Checks access when a read is unavailable. Missing signals or a changed PR head leave that part incomplete.

**Observed** records collection start. **Refresh work** becomes available after five minutes or the displayed cooldown. A temporary failure can leave earlier evidence visible with its original time. Changed or revoked access hides it. Filters and pagination use the cached sample.

## Shared command and bounds

Call `repository_work` with `workspaceId`, `repositoryId` and `sourceId`. An uncached collection uses one fixed GitHub metadata query and at most one query for sampled PR signals. Responses are limited to 64 KiB. [Releases](releases.md), Work and other contextual reads share ten uncached collections per minute per credential across workspaces. Removing enrollment clears that pair's derived cache. [Platform limits](cloudflare-capacity.md#cloudflare-free-plan-compatibility).

## Provider contracts and recovery

Restore workspace authority, source enrollment, migrations and independently held credentials together. A UI rollback does not require restoring a previous database. [Work cache recovery](release.md#pull-request-and-issue-context). GitHub documents the [PR](https://docs.github.com/en/graphql/reference/pulls), [issue](https://docs.github.com/en/graphql/reference/issues), [commit and check](https://docs.github.com/en/graphql/reference/commits) schemas and [GraphQL limits](https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api).
