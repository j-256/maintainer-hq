---
title: Repository workspaces
description: Find repository evidence, resolve unmet expectations and review changes across repositories.
---

# Repository workspaces

Open **Repositories**, choose a repository, and expand **Expectation check** to see what needs attention. Use **Edit expectations** to change HQ's rules or follow a resolution action to the system that owns the evidence.

## Browse the inventory

Search by repository name, description or linked project. Filter by status and tracking, then sort by name, attention, project or metadata update. Status counts cover the whole workspace. The result range covers the matches. The URL keeps search, filters, order and page when you open a repository or return. Owners can use **Review enrollment** to discover additions or reconcile renames and archive state. [Fleet enrollment](fleet-enrollment.md).

## Read the repository overview

| Open | What to check |
| --- | --- |
| Access & operations | Your HQ role, client restrictions, enrolled credential availability and who owns the operation. Maintained and Watchlist are tracking choices. [Provider permissions](access.md#repository-and-provider-permissions). |
| GitHub evidence details | Source, observation time, CI results, scanner coverage and findings. A disabled or stale source can still have inspectable history. **Sources** opens [GitHub coverage](github.md) for this repository. |
| Operational checks | **Check linked resources** reads saved hook and monitor associations through their enrolled connections. It does not send a delivery or run a probe. **Retry saved result** reads HQ's retained result without spending the provider-read budget or extending freshness. |
| Linked resources | Exact totals and small previews of linked Hooks, Monitoring and Secrets resources, including shared or disabled resources. Open a resource for details or its repository section for the full list. |
| Recent activity | **View journal** opens the repository history. **View refresh receipt** opens the recorded GitHub run. Failed reads offer a retry. |

For open PRs, issues, release tags, deployments or dependency changes, use [Work](repository-work.md), [Releases](releases.md) or [Dependencies](dependencies.md). An upstream repository link requires an explicit GitHub source or observation.

## Resolve an expectation

The editor retains your draft while you inspect evidence or configure a resource. Choose the action beside the expectation.

| Expectation | How to resolve it |
| --- | --- |
| Hooks | Link a subscription and inspect routing. Each name must resolve uniquely in a complete inventory to an enabled subscription with a destination. Verify webhook installation and delivery separately. [Hook expectations](hooks.md#resolve-hook-expectations). |
| Monitoring | Choose the connection, create or edit the target and schedule, then **Link monitor**. Every linked target needs a fresh passing check and a fresh completed, enabled scheduler run matching the saved configuration. An open incident remains a warning during recovery. |
| CI | Include the repository in a GitHub connection and refresh its default-branch checks. Inspect incomplete or failed checks and open GitHub to change a workflow. |
| Security | Inspect findings and required scanner coverage for each source. Zero findings from an incomplete read leave a gap. Owners and operators can change required scanners. Optional scanners still collect and display findings. [GitHub coverage](github.md). |
| Visibility | Compare the expected and observed values. Change actual visibility on GitHub, then refresh evidence for a fresh comparison. |
| Review date | Choose **Complete review**, enter an outcome, and optionally choose the next future UTC date. An empty date clears the schedule. Completion records repository and project Activity and leaves other expectations intact. |

Owners configure connections. Operators can request GitHub refreshes within the shared cooldown. Provider changes need the relevant authority in HQ and at the provider. **Not inspected within this read** means HQ hit a bound. Follow **Manage hooks** or **Manage monitoring** to page through that provider's resources. A failed refresh preserves the original evidence deadline.

A review completion requires metadata-edit access. Concurrent edits preserve the typed outcome. If the response is lost, reopen its URL and choose **Check saved review** or **Retry same review**. Automation uses `expectation_review_complete` and `expectation_review_get`. Keep the original inputs and review ID. Unsaved form fields stay in the tab.

## Set expectations across repositories

1. In **Repositories > Set expectations**, select up to 50 repositories. A project-scoped list stays within that project. **Select this page** selects visible rows. **Select all matches** requires the complete result to fit.
2. Choose fields or a preset. **CI and security** requires both. **Running service** adds monitoring. **Observe only** removes HQ's four CI, security, monitoring and hook requirements. Presets preserve scanner choices. Select an empty note or review date to clear it deliberately.
3. Under **Repositories and exceptions**, exclude repositories or override a field per repository. **Resolve expectations** opens a repository's resolution flow while keeping the batch draft.
4. Choose **Review changes** to inspect each before/after value, then **Apply**. All reviewed changes save together. Unchanged rows keep their revisions. Changing a rule leaves provider configuration and existing observations intact.

Owners and operators with metadata-edit access can apply. If authority or revisions change, go **Back to choices**, choose **Use latest repository versions**, and review again. After an interrupted Apply, keep the original `expectationReview` URL. Use **Check saved receipt** or **Retry same review**. An absent receipt may mean Apply is still running. Closing does not cancel it. [Command schemas for `expectations_plan`, `expectations_review` and `expectations_apply`](commands.md).

## Shared resources and deliberate links

In the provider detail view, select the exact repositories and save their links. Saving replaces the reviewed set against its connection and link revisions. Viewers can inspect it. A project association does not link every repository. Check shared impact before operating a target or subscription. In Secrets, review every destination, including destinations outside the repository that opened the form.

## Activity attribution

HQ captures associated repositories when it records provider operation intent or GitHub refresh events. Reassigning a resource leaves its old Activity in place. Link edits record both affected sets. A repository journal includes general updates to a relevant goal, while explicitly attributed updates stay with their own repositories. [Activity journal](activity.md).

## Shared commands and bounds

| Command | Scope |
| --- | --- |
| `repository_context`, `activity_feed` | Repository metadata and a separate journal preview, up to three resources per kind or three journal groups. |
| `repository_resources`, `resource_repositories`, `resource_repositories_save` | Page through links, read one set, or save an explicit set. Up to 100 repositories per set, 1,000 associations per workspace and 25 links per read page. |
| `repository_coverage_get` | Read retained evidence and saved progress for one authorized repository. Its generation time dates the HQ read. |
| `repository_coverage` | Check linked resources. Limits include 12 resources, 12 connections, 12 provider calls, eight subscription pages, two concurrent reads and a 60-second elapsed limit. A set above the connection bound is rejected before provider work. Omitted links remain unverified. |

Manual checks have a one-minute cooldown. Scheduled Hookrelay inventory resumes across pages, normally starting another pass after five minutes. Hook configuration evidence lasts at most 15 minutes from the earliest inventory observation. Monitoring has its own check and scheduler deadlines. Changed links, credentials and configuration can invalidate earlier evidence. [Coverage recovery](release.md#operational-coverage-recovery) and [resource costs](cloudflare-capacity.md#cloudflare-free-plan-compatibility).
