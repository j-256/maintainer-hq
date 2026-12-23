---
title: Cloudflare capacity and costs
description: Compare measured HQ workloads with Workers and D1 limits, and find alternatives for Free installations.
---

# Cloudflare capacity and costs

HQ's released profile requires Workers Standard. Use the measurements below when choosing a plan or increasing collection volume. For a failed operation, start with its [receipt and support reference](diagnostics.md#start-with-the-operation-receipt).

## Cloudflare Free-plan compatibility

Scheduled GitHub collection exceeds Free limits at the tested workload. A Free-oriented fork must omit `limits.cpu_ms` and `limits.subrequests`, disable scheduled collection, and leave GitHub sources disabled. That sacrifices automatic freshness. A smaller request batch alone cannot resolve CPU and database limits.

| Per-invocation resource | Free | Paid | GitHub collector evidence |
| --- | --- | --- | --- |
| CPU | 10 ms | 30 seconds for minute Cron | One hosted repository used 23-42 ms CPU. The 42 ms pilot took 4.18 seconds wall time. |
| External subrequests | 50 | 10,000 default | For 20 repositories, 120 requests projected at one page per list. A local fixture completed the fully paginated 360-request maximum. |
| D1 queries | 50 | 1,000 | A local 50-repository fixture used about 90-180 SQL statements per slice, counting batched statements individually. An idle tick used eight statements and no GitHub requests. |

The comparison uses limits and collector evidence dated 2026-09-06. CPU is hosted telemetry. SQL statement counts describe application work. Binding calls, billable D1 rows, and fleet-wide row totals require separate measurements. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

HQ caps each invocation at 2,000 ms CPU and 1,000 total subrequests. Peak scheduled CPU was about 403 ms in the seven days ending 2026-09-07. Free fixes its internal-service limit at 1,000 subrequests. A ceiling can terminate collection and consume a recovery attempt. Correlate its platform outcome with the job receipt and lease before retrying or raising a limit. [Wrangler limits configuration](https://developers.cloudflare.com/workers/wrangler/configuration/#limits) and [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

**Logs.** Free allows 200,000 events/day with three-day retention. Paid includes 20 million/month with seven-day retention. At 50 repositories every five minutes, two events per attempt plus one batch event per minute project about 30,000 events/day before retries, HTTP traffic, and other Workers. Automatic invocation logs are disabled. Limits checked 2026-09-06. [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) and [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)

Authorized operators can inspect raw logs. Successful API requests add no application logs. HQ retains each source's latest refresh receipt after older receipts expire. A receipt reference can outlive the platform logs.

### Other reads and writes

These bounds apply to an individual operation. Total cost depends on traffic, fanout, D1 rows and indexes, and provider-side work. Free CPU compatibility remains unverified.

| Read | Requests and limits |
| --- | --- |
| GitHub coverage | `github_coverage` reads visible rows from D1. Statement count is independent of repository count. Source fanout and response bytes are bounded. |
| Credential coverage | `repository_credential_coverage` compares two authorized metadata snapshots. No decryption or provider request. |
| Overview | `workspace_attention` reads HQ data. For at most two selected connections, each `attention_connection` uses two Hookrelay calls or three Monitoring calls. Responses allow 256 KiB. Explicit resource context allows 1,000 association rows. |
| Personal triage | One row per workspace membership holds a bounded set of finding keys and marks. Visits with unchanged keys skip the update. [Personal queue](overview.md#keep-a-personal-queue) |
| Workspace PRs | Each [saved sample page](repository-work.md#shared-command-and-bounds) rechecks local authority in D1. App records have a smaller page allowance for grant and authority checks. A full explicit batch starts up to ten separate Work reads, each subject to the shared budget. Hosted Free CPU and query usage remain unverified. |
| Repository overview | `repository_context` reads local associations and exact counts. The separate `activity_feed` query runs while the section is open. JSON membership scans consume CPU and rows. |
| Releases and repository work | An uncached release read uses at most one GraphQL query and one immutable-SHA comparison. PR and issue context uses at most two GraphQL queries. [Releases](releases.md) and [repository work](repository-work.md) |
| Fleet discovery | One GraphQL query per uncached page. Account discovery uses up to four pages. Page review verification uses at most two queries within one deadline. Discovery shares the credential budget and cooldowns for contextual reads. [Fleet enrollment](fleet-enrollment.md) |

Five-minute caches and a shared credential budget of ten contextual collections per minute limit repeated provider reads. Leases, counters, parsing, and notifications still consume CPU or D1 operations.

| Write | Retained work |
| --- | --- |
| Workspace push and Activity | One pending-outbox query per idle tick. Completing a GitHub refresh adds a result read. Change comparison reuses the acceptance statement. Activity associations and triggers survive receipt pruning. [Workspace push](push.md) |
| Bulk expectations and review outcomes | `EXPECTATION_BULK_LIMITS` bounds selections, review bytes, pending reviews, and cleanup. Atomic batches write receipts, Activity links, clocks, and notifications. Resolution reuses bounded Monitoring reads and GitHub cooldowns. |
| Project organization | `PROJECT_ORGANIZATION_LIMITS` bounds assignments, targets, inputs, pending reviews, and cleanup. One batch can update projects and repository links and record both affected projects in Activity. |
| Fleet enrollment | The byte-bounded cache holds the latest discovery. Apply writes local identities, receipts, Activity, and structural clocks. Pending-plan cleanup leaves applied history intact. |

After an interrupted edit, inspect its original review ID. Opening a GitHub receipt reads the selected result and bounded source history.

**Account imports.** A local App fixture with 100 granted repositories and one existing HQ repository used 563 D1 calls on cold discovery, 371 preparing a warm review, and 34 applying it. The largest statement used 95 parameters. Reproduce with `npx vitest run test/github-app-discovery-authority.test.ts --reporter=verbose --silent=false` and inspect `APP_RESOURCE_ACCOUNT`. Discovery and preparation exceed the [D1 Free limit](https://developers.cloudflare.com/d1/platform/limits/) of 50 queries per Worker invocation, checked 2026-12-23. Paid permits 1,000. Exceeding the limit interrupts the request. Recover the same review before retrying. Smaller grants reduce authority work without guaranteeing Free compatibility. One due account runs per separate five-minute invocation to isolate it from evidence collection. Deployment CPU, simultaneous account backlogs, and live provider latency are unverified. [App capacity](github-app-reference.md#resource-limits-and-free-plan-compatibility)

**Linked resources.** `COVERAGE_LIMITS` caps provider fanout and the shared workspace read budget. Hookrelay and Monitoring share 12 calls per check. Hookrelay reads up to eight subscription pages per connection, reusing one inventory. The browser does not poll, and fleet assessment makes no per-repository provider calls.

Excess fanout fails before provider work. Leases, accepted evidence, invalidations, and notifications consume D1. An incomplete inventory leaves identity or absence unverified. Inspect the paginated Hooks workspace for the missing evidence. Free CPU, KV, and D1 usage remain unmeasured across HQ and Hookrelay.

### Dependency maintenance and Hook setup

| Dependency operation | Bounds and evidence |
| --- | --- |
| Browse cached lists | No provider calls. The local D1 regression stays below 15 statements regardless of page occupancy. |
| Inspect an uncached repository | Up to 20 GitHub requests and four optional public npm reads. Tree limit 12,000 entries. Decoded files allow 1 MiB each, 4 MiB total. |
| Review a PR head | Separate byte-bounded enrollment cache. Inspections use the shared credential budget and five-minute cache. Hashing, parsing, and version analysis consume CPU. |
| Submit an override PR | Up to 20 evidence reads and six operation calls. No registry calls. Ten starts per workspace per five minutes, one-minute execution lease, one-minute reconciliation cooldown per operation. |

One local authenticated renewal on 2026-09-09 took about 55 service statements, above Free's 50 queries per invocation. The fixture uses an Owner, scoped encrypted credential, one override, policy/manifest/lockfile inputs, immutable reads, authority and base-head rechecks, durable acknowledgements, and Activity. Batching reduced binding calls. HTTP middleware and push overhead are additional. Hosted Free quota failure, billable rows, and per-request CPU remain unmeasured.

Reproduce the SQL statement and binding-call measurements locally. Platform limits checked 2026-09-09. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [D1 batch semantics](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), and [Wrangler limits configuration](https://developers.cloudflare.com/workers/wrangler/configuration/#limits)

```sh
npx vitest run test/dependency-operations.test.ts -t 'measures the authenticated write'
```

Use Paid for hosted PR submission to allow per-effect authorization and durable recording. On Free, leave repository write credentials unconfigured and use the repository CLI and CI. Skipping hosted inspection leaves dashboard evidence absent or stale. If a quota interrupts a write after a provider effect, inspect and reconcile the original receipt.

**Hook setup.** A reviewed setup performs a bounded provider plan and apply. The provider separately caps GitHub inspection and installation calls. `HOOK_LIMITS.PENDING_REVIEWS` limits open reviews per actor. HQ records intent, outcomes, project/repository links, Activity, and invalidation. Free CPU and D1-query compatibility remain unverified. Leaving the provider's `provision` grant disabled retains metadata linking and authorized routing without online installation.

Inspect `hq.hooks.setup` for the operation reference, state, reason, link completion, and elapsed time. Routing-only or link-pending outcomes remain partial. An uncertain external write remains indeterminate. Setup does not poll. Its diagnostic excludes credentials and private provider material.

## Hosted capacity verification

On 2026-09-06, about 50 active repositories completed two unattended sweeps on Paid. Each used 307 GitHub requests and drained in about two minutes, with one attempt per repository. Receipts covered every repository. Incomplete results reflected repository or endpoint access. Some console and invocation logs were absent from the query.

| Scheduled invocation sample | CPU | Wall time |
| --- | --- | --- |
| 20 repositories | 354 ms | 30.09 seconds |
| 9 repositories | 129 ms | 10.36 seconds |
| Idle | 5 ms | Unreported |

These samples do not measure total sweep CPU. Twelve such sweeps per hour would use about 3,700 GitHub requests before other clients or manual reads. The observed repeat began about six minutes later. A five-minute source interval determines eligibility, and the minute scheduler can add a tick.

**Scheduled Hook coverage.** The maximum D1 estimate is `1 + SCHEDULE_CONNECTIONS * (3 + SCHEDULE_REPOSITORIES)`. Defaults in `COVERAGE_LIMITS` project about 60 statements per invocation before push, other scheduled services, and trigger writes. The provider bound is `SCHEDULE_CONNECTIONS * SUBSCRIPTION_PAGES` calls, each consuming Hookrelay resources. HQ retains one schedule row per connection.

The projection exceeds Free's 50 D1 queries per invocation. Paid allows 1,000. Hosted Free behavior and billable rows remain unmeasured. Removing Cron disables background Hook and GitHub collection and leaves explicit reads available. Evidence ages until checked again. Limits checked 2026-09-28. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) and [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

| Scheduled Hook event | What to inspect |
| --- | --- |
| `hq.hooks.coverage.source` | Workspace, connection, accepted count, and outcome. `inventoryLimitReason` identifies page/budget limits, missing records, future timestamps, or repeated cursors. `providerClockSkewMs` records maximum positive skew. |
| `hq.hooks.coverage.completed` | Shared `runId`, processed connections, stored observations, provider requests, elapsed time, and failure or limit flags. |

Freshness starts at the earliest HQ read-start or provider page time. `COVERAGE_LIMITS.HOOK_CLOCK_SKEW_MS` bounds tolerated skew. Excessive future times leave coverage incomplete. Interrupted work leaves prior evidence to expire, and an expired lease can be reclaimed. A fleet backlog can exceed evidence lifetime. These events exclude raw subscriptions, credentials, and provider exceptions.

## Dependabot timeline resource bounds

Opening the timeline reads saved data. The browser bounds selected entries, per-entry candidates and occurrences, and total occurrences. Reaching a bound leaves overlap coverage incomplete.

| Action | Cost or limit |
| --- | --- |
| Inspect one schedule | Up to five external GETs. YAML and normalized evidence are each capped at 128 KiB. Parsed nodes and normalized entries are bounded. |
| Browse inventory | Ten repositories per page, up to 2 MiB per response. |
| Refresh 50 repositories | Up to 250 provider GETs across 50 commands. Two concurrent browser readers share ten inspections/minute per credential. Allow at least five budget windows, longer with contention, leases, or cooldowns. |
| Retain 50 full cache rows | About 6.25 MiB of normalized payload before indexes and other data. Cache and trigger writes also consume D1 rows. |
| Submit a reviewed schedule | Up to five provider reads and six Git/PR calls including base-branch checks. The authenticated local fixture used over 50 and under 100 SQL statements, batched into at most 50 binding calls. |

Use Paid for guarded schedule submission. Its statement workload exceeds Free's 50-query limit, and batching has not established Free compatibility. Free also limits a request to 10 ms CPU and 50 external subrequests. Paid allows 1,000 D1 queries per invocation. Per-request CPU, billed rows, aggregate traffic, and Free read-only compatibility remain unmeasured. Limits checked 2026-10-26. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

To avoid hosted PR writes, inspect or draft in the timeline and edit the YAML through the repository's Git workflow. For a lost submission response, inspect the same saved receipt and use read-only reconciliation. `hq.dependabot.inspected` identifies the workspace, source, repository, read reason, and configuration state. `hq.dependabot.operation` identifies the operation, action, phase, and outcome reason. Both report request count and elapsed time and exclude YAML and provider bodies.
