---
title: Activity journal
description: Find workspace changes, read goal history and recover GitHub refresh receipts.
---

# Activity journal

Open **Activity** to search the authorized workspace journal by text, type, or repository. Expand a goal to read its updates. The pinned goal keeps its full objective and latest reported state when filters change. A reported check describes what its author reported. For provider evidence, open the associated resource.

## Reading and navigation

| Goal status | How to read it |
| --- | --- |
| Active or blocked | The source reported execution or a blocker. After five minutes, **Awaiting goal sync** marks the last report as stale. |
| Paused | The objective stays open while execution is paused. |
| Cleared | The source removed the goal. Its objective and history remain available. |
| Completed | The source reported completion. |

The main pager keeps each goal together. Each expanded goal has its own pager. Older pages hold their event order fixed while new events arrive. **Newest updates** returns to the newest events within that page. **Return to live activity** includes new arrivals. Times follow your timezone. A failed refresh retains the last successful read. [Workspace push updates](push.md).

## GitHub refresh events

Choose **View refresh receipt** on an event to inspect its source, run, repositories and changed evidence categories without leaving the journal. **Refresh receipt** checks progress. Unchanged scheduled collections usually have receipts only. A receipt may expire while the event and its original repository attribution remain.

**Collected** means collection completed. Inspect the checks and findings for their results. **Access / feature gap** means available diagnostics point to access or feature availability. Other failures, timeouts and incomplete reads need collection attention. Older records may have no change comparison or receipt link.

## Associating work with a goal

Choose a goal in the note form or pass its `goalId` to `activity_add`. For repository work, include the enrolled repository's `resourceId`. A repository journal includes general updates to a goal once a matching repository event exists at that page's watermark. Updates explicitly tied to other repositories stay in their own context. Later resource links do not change old attribution. [Repository Activity](repositories.md#activity-attribution).

Use `goal_sync` when the source creates, pauses, resumes, clears, completes, or confirms a goal. Confirm active execution at substantive milestones after checking the source. Use `activity_add` for the work accomplished, verification results, and blockers. Reporters can link updates only to goals owned by their bound reporter and owner. Human writers can select any goal in the workspace.

## Reporting identity and retries

Retry an event with its original `eventId` and unchanged content. Changed content conflicts. For goals, preserve the original `objective`, `sourceId`, `goalId`, owner and `startedAt`. Supply the actual source status and `reportedAt` in UTC ISO 8601. Older reports cannot replace newer state. Exact retries keep the original receipt time.

## Shared read contract

Use `activity_feed` for groups and standalone events, `goal_activity` for one goal, or `activity_list` for a bounded recent list. Keep filters with their cursors. Use `nextCursor` for older entries, `viewCursor` to revisit a page, and the group's `eventsCursor` for updates at the same watermark. Back up journal records, goals and insertion ordering together before migrating. [Command schemas](commands.md).
