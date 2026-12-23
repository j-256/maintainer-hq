---
title: Pull requests and issues
description: Find requested reviews, failing PR checks, dependency updates and aging issues.
---

# Pull requests and issues

Any workspace member can open **Pull requests** to find PRs across active repositories. For one repository, open **Work**. Select a PR or issue title to open its discussion on GitHub, a head commit to inspect its code, or a check to open the PR's Checks tab. **All pull requests on GitHub** opens the full list.

## Check pull requests across repositories

1. Read the count of active repositories with current PR samples. Opening this page reads HQ's cache. **Load more saved samples** continues a partial read. For repositories on multiple sources, HQ shows the latest readable sample once.
2. Choose **Check next** to read up to ten missing or stale repository and source pairs in sequence, starting with missing samples. A repository search narrows this batch. **Stop checking** interrupts the batch and keeps completed results. If HQ pauses, check the displayed retry time. Expand **Repository coverage and individual checks** for individual reads, gaps, and sample totals.
3. Filter by check, review, bot, or age. Search by repository, number, or PR title. Open the PR title or check to act on GitHub. **Last known** marks samples at least five minutes old. Only current failed checks and pending non-draft reviews appear in [Overview](overview.md).

An empty result only describes the loaded samples. Check coverage, including repositories without an enabled source, before ruling out work.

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

Call `workspace_pulls` with `workspaceId`. Pass the returned `next` as `after` until it is null, even if a page had no readable samples. One response covers at most ten enrolled cache records, including at most two GitHub App records, and allows 512 KiB. The browser loads ten pages at a time. Repository and source revisions, credential identity, and local App authority must still match. This command never refreshes GitHub.

Call `repository_work` with `workspaceId`, `repositoryId` and `sourceId`. An uncached collection uses one fixed GitHub metadata query and at most one query for sampled PR signals. Responses are limited to 64 KiB. [Releases](releases.md), Work and other contextual reads share ten uncached collections per minute per credential across workspaces. Removing enrollment clears that pair's derived cache. [Platform limits](cloudflare-capacity.md#cloudflare-free-plan-compatibility).

## Provider contracts and recovery

Restore workspace authority, source enrollment, migrations and independently held credentials together. A UI rollback does not require restoring a previous database. [Work cache recovery](release.md#pull-request-and-issue-context). GitHub documents the [PR](https://docs.github.com/en/graphql/reference/pulls), [issue](https://docs.github.com/en/graphql/reference/issues), [commit and check](https://docs.github.com/en/graphql/reference/commits) schemas and [GraphQL limits](https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api).
