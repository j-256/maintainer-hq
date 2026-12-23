---
title: Read the fleet overview
description: Find observed problems, overdue reviews, and missing evidence across repositories.
---

# Read the fleet overview

Any workspace member can open **Overview** from the HQ logo. Start with **Problems** and follow a row's action to the check, alert, or review. Open **Details** to see the evidence, source, and observation time.

1. Select **All tracking** or narrow the queue to maintained, watchlist, or reference repositories. Search by project, repository, connection, or reason. The URL keeps your filters.
2. Check **Coverage gaps** even when Problems is empty. Expand a group to inspect individual repositories, or use **Review all with this status** to open the broader GitHub evidence view.
3. Open [Pull requests](repository-work.md#check-pull-requests-across-repositories) to check which active repositories have recent PR samples. Owners can use [Connect GitHub](fleet-enrollment.md#import-a-github-account) to import an account. Follow the missing repository count to review gaps. Check the scan date and any access warning before relying on these totals. Enrollment counts active records visible through that connection. Monitoring counts records selected for collection, regardless of evidence freshness.

**Search workspace** is available throughout HQ. Press Ctrl+K or Command+K, enter a repository, project, or task such as "failing", and use the arrow keys and Enter to open a result. Escape closes search. An archived result is labeled.

## Read status with its evidence

| Category | What to look for |
| --- | --- |
| Problems | Failed default-branch CI, security findings, visibility mismatches, failed PR checks, pending non-draft PR reviews, exhausted hook deliveries, unresolved signals, open incidents, or fresh check failures. Optional expectations still surface observed failures. |
| Reviews | A repository expectation or project Portfolio decision passed its review date. A project appears once, even without repositories. |
| Coverage gaps | A required outcome is missing, collection is disabled, a provider read failed or was limited, or evidence is stale or future-dated. **Last known** dates an earlier observation. |

Counts reflect the selected tracking and personal filters before text search. They count findings, including the members of collapsed groups. Problems sort first, then reviews and coverage. Within a category, severity and project Importance take precedence. Visibility mismatches come before CI and operational failures, then PRs and security counts. Findings for the same repository stay together within their category. Shared GitHub gaps group by tracking, status, source, and reason.

## Keep a personal queue

**New since last visit** compares findings with the previous unfiltered Overview. The first visit sets the baseline. Each visit records up to 1,000 findings after saved PRs and the first operational connection page finish loading. Additional connection pages and limited PR reads can change what is comparable.

Under **Details**, choose **Acknowledge** or **Snooze for 24 hours**. The finding moves to **Saved** for you in this workspace. Select **Restore** there to bring it back immediately. A different finding, such as a new failing commit or a changed alert count, returns to the queue. An identical refresh keeps your choice. HQ retains the latest 200 choices. Saving leaves the underlying problem and everyone else's queue unchanged. If another tab saved first, select **Reload choices** and check the result before retrying.

## Follow the relevant resource

Open a repository's **Operational checks** to see the linked hooks and monitors behind its assessment. A resource needs an explicit association. A healthy monitoring assessment requires fresh evidence matching the target configuration. [Resolve a repository expectation](repositories.md#resolve-an-expectation).

**Operational connections** below the queue shows up to two Hooks or Monitoring connections at a time. Page through connections to change which contribute to the counts. Hooks uses a signal and delivery sample and the first exhausted-delivery page. Repeated signal codes are grouped. Monitoring uses the scheduler snapshot and the first pages of targets and open incidents. Open the provider workspace for further pages.

## Refresh and live updates

**Refresh operations** rereads the displayed connections. Preview times age locally after a minute. A read failure offers a retry. To collect new GitHub evidence or run a monitoring probe, open its source or target and inspect the resulting receipt. The live indicator tracks HQ's connection to your browser. [Live updates](push.md) and [troubleshooting](troubleshooting.md).

## CLI and MCP

Use `workspace_attention` for filtered, paginated repository evidence and reviews, `attention_connection` for one operational connection ID and revision, and `workspace_pulls` for saved PR samples. Each requires workspace read access. The commands return individual findings or samples so clients can group and filter them locally. Use `triageKey` on findings or `triageKeys` indexed by PR number on actionable samples.

Read `triage_get` with `workspaceId` for your revision, previous keys, and marks. Ignore marks past their `until` timestamp. With read and preferences write access, send `triage_update` with that workspace, revision, and a `change` containing `action` and `key` for `acknowledge`, `snooze`, or `restore`. For `visit`, send the full list of distinct `keys` within the visit limit. A revision conflict requires a new read. [Command schemas](commands.md).
