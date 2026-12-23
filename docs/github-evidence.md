---
title: GitHub evidence contract
description: Interpret scanner and CI results, refresh receipts, scheduling limits, and credential changes.
---

# GitHub evidence contract

In **Settings > GitHub evidence**, inspect a repository to see its accepted observation. Open the refresh receipt for the outcome of a particular attempt. [GitHub coverage guide](github.md)

## Evidence scope

| Category | What HQ collects | How to interpret it |
| --- | --- | --- |
| Repository and head | Enrolled repository identity and its default branch's commit | Missing metadata invalidates the read. A missing head leaves CI unverified. |
| CI | Aggregate Check Run and commit-status counts for that commit | Passing requires a complete rollup, at least one success, and no pending or unsuccessful results. Empty or skipped-only results cannot pass. |
| Dependabot and secret scanning | Open repository alerts, with secret literals hidden | Zero requires a complete read of the category. |
| Code scanning | Open default-branch alerts | Other branches are outside this count. |

HQ validates commit identity, unique CI state counts, and totals. Branch protection requires separate evidence. With partial scanner coverage, findings are a lower bound. Only complete reads across all supported scanners establish zero findings overall.

`current` means complete, unexpired coverage for the matching source configuration and repository identity. `requirements_met` permits unread scanners explicitly marked optional. HQ still collects every scanner and displays all observed findings. [Resolve a scanner gap](github.md#resolve-access-or-feature-gaps)

## Safety and bounds

- **Pagination.** Pages must preserve origin, endpoint, filters, and forward progress. Redirects, repeated or overlapping pages, and inconsistent totals prevent complete coverage. Reaching a request budget records a limited result.
- **Privacy.** Requests use fixed REST/GraphQL endpoints, API version, body sizes, and deadlines through body consumption. Secret scanning uses `hide_secret=true`. HQ retains allowlisted fields and builds web links from the enrolled name. Raw bodies, literal secrets, descriptions, commit messages, and supplied links stay out of receipts.
- **Freshness.** Expiry starts at observation time. Source policy and App grant expiry can shorten it. Retrying, reading coverage, or recording the receipt cannot extend it.

## Source ownership and credential custody

Owners select the credential, enrolled repositories, collection interval, and freshness window. Every revision cancels queued work tied to the prior revision. A save conflict preserves the draft. [Delegate GitHub scheduling](automation.md#unattended-github-source-scheduling)

| Change | Effect on evidence |
| --- | --- |
| Rename the source | Preserves qualifying observations |
| Remove a repository | Excludes its old results |
| Disable the source or replace credentials | Expires incompatible evidence |
| Shorten freshness | Can advance expiry. Extending freshness or re-enabling collection cannot revive expired observations. |

For [connection deletion](github.md#delete-a-connection) from the CLI or MCP, call `github_source_delete_plan` with `workspaceId`, `sourceId`, and the current `revision`. Review the repository names and account checks. The same owner must call `github_source_delete_apply` with `workspaceId`, `planId`, and `fingerprint` within five minutes. Retry an interrupted apply with the same inputs to recover the receipt. A changed connection or account policy requires a fresh review. The deleted GitHub source ID stays reserved to prevent delayed requests from recreating the connection.

**GitHub App.** Accept the workspace grant for the exact repositories and capabilities. Provider authority and local grant/key revisions govern renewal. Tokens stay in bounded process memory. [GitHub Apps](github-apps.md)

**Manual credential.** Use protected input to set the private `GITHUB_CREDENTIALS` catalog. Each reference has exactly `workspaceId`, `name`, and server-only `token`. Owners see reference names. D1 uses a digest for job identity and shared cooldowns. Disable affected sources, rotate the binding, then re-enable them. Grant only the [reads required by the collector](#references).

## Durable execution and recovery

| Receipt state | Interpretation or action |
| --- | --- |
| Queued or running | Intent and selected identities are saved before the first read. Retry an interrupted submission with the same actor, refresh ID, source, and revision. Only one job runs per source. |
| Claimed | A 45-second lease binds the item. Manual jobs recheck the requester and credential. Scheduled jobs use the enabled source. Acceptance rechecks authority, revisions, scope, lease, observation order, and capacity. |
| Interrupted | Cron recovers leases and queued items. Recovery stops after three attempts or when the job is over one hour old. Inspect the terminal receipt. |
| Rate limited | All sources using the token honor its cooldown. Unread items wait. The rate-limited item's incomplete result requires a new refresh. |
| Partial or failed | Each attempted repository retains its outcome. A failed read cannot renew a previous pass. `lastSuccessAt` advances only when every selected repository was completely read. |

Manual starts and terminal outcomes enter Activity. Scheduled outcomes enter Activity when evidence or source errors change. Completed receipts expire after seven days except the latest per source. Activity has separate retention. After receipt expiry, inspect history before reusing an old refresh ID.

### Scheduling and request costs

| Bound | Consequence |
| --- | --- |
| Source | Up to 100 repositories. A source interval determines eligibility. Manual starts require a one-minute gap. |
| Worker execution | HTTP background work handles one repository within 25 seconds. Enabled Cron runs every minute, handling at most 20 sequential repositories in two minutes. Each claim reserves 20 seconds for collection and five for acceptance. |
| Provider requests | Three scalar reads plus three endpoints at up to five pages of 100 entries yield at most 18 requests per repository, or 360 per full slice. |

A 50-repository fixture drains in three ordinary Cron slices. Backlogs and slow reads extend completion. The full slice exceeds Workers Free's external-request allowance. Hosted collection also exceeded Free CPU in the measured pilot. [Free-plan evidence and fallback](cloudflare-capacity.md#cloudflare-free-plan-compatibility)

For 50 repositories every five minutes, six requests each project 3,600 per hour. Full pagination projects 10,800 against a shared personal-token allowance of 5,000 per hour. Inspect cooldowns and lengthen the interval when needed. [GitHub rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)

## Bounded coverage reads

`github_coverage` takes unique workspace repository IDs and an optional source ID. Workspace readers receive rows in requested order from HQ storage after authority and revision checks. Reporter and publisher credentials cannot call it. Release context uses a [separate on-demand read](releases.md).

| Inspect | Meaning |
| --- | --- |
| Accepted check and timestamps | The selected source must enroll the repository. Observation, receipt, and expiry times are distinct. |
| Scanner requirements | Each check has a `required` flag. Use revision-checked `repository_update` to edit it. Missing results stay unknown. |
| Latest item | Inspect attempts, repository name, and source revision. A queued or never-attempted cancelled item can coexist with older accepted evidence. |
| Read errors | Narrow selections that exceed repository, source-row, or UTF-8 response limits. Malformed records fail explicitly. A UI retry rereads saved coverage without contacting GitHub. |

## Dependabot schedule observations

Opening the [timeline](dependencies.md#dependabot-schedules) reads a per-enrollment cache. An explicit inspection uses at most five GETs for repository/default branch, head/root tree, nonrecursive root tree, nonrecursive `.github` tree, and selected immutable blob. Complete trees are required to establish absence.

Symlinks, truncation, duplicate paths, ambiguous filenames, invalid UTF-8, blob identity mismatches, and oversize responses preclude editing. HQ keeps normalized schedules and safe file/commit IDs. Inspection shares contextual leases, five-minute caching, credential budgets, and cooldowns. Workspace revisions expose concurrent inventory changes.

Review preparation uses the shared budget to prove the immutable blob. Submission re-inspects through the reviewed writer. Client projections use IANA zones and reject ambiguous DST times. Check freshness and projection limits before relying on overlap results. [Timeline resource bounds](cloudflare-capacity.md#dependabot-timeline-resource-bounds)

## Deployment and verification boundary

Apply D1 migrations, establish workspace membership and read credentials, then verify the actual Cron trigger and receipts. Disabled release profiles have no trigger. Recover D1 and private credentials separately. Local fixtures exercise scheduler and permission behavior. Verify real repository access on the protected installation. [Hosting gates](hosting.md)

## References

GitHub defines the [REST endpoints](https://github.com/github/rest-api-description/tree/main/descriptions/api.github.com), [commit status rollup](https://docs.github.com/en/graphql/reference/commits#statuscheckrollup), and [Check Run states](https://docs.github.com/en/graphql/reference/checks#checkrunstate). Scanner reads use its [Dependabot](https://docs.github.com/en/rest/dependabot/alerts), [code scanning](https://docs.github.com/en/rest/code-scanning/code-scanning), and [secret scanning](https://docs.github.com/en/rest/secret-scanning/secret-scanning) APIs.
