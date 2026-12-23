---
title: Diagnostics and recovery
description: Interpret evidence gaps, support references, and Worker logs.
---

# Diagnostics and recovery

## Start with the operation receipt

1. Open **Settings > GitHub evidence** and select the repository's refresh receipt, or use **Connections > Refresh history**. Copy the refresh reference before retrying. The CLI and MCP expose the same receipt with `github_refresh_get`.
2. Search by repository name. **Needs attention** covers collection failures, access gaps, and cancellations. **Changed** compares accepted evidence with its predecessor. **All** includes unchanged results. Selecting a repository in the summary clears filters and focuses its result. A complete collection can still report failing CI or security findings.
3. Expand **Collection diagnostics** for requests started (including failures), list pages parsed (including pages later rejected), wall time, and each category's stopping reason. Metadata and branch-head reads count as requests only. Counters cover the recorded attempt. Older receipts with `diagnostics: null` leave the count unknown. Timing changes alone do not create Activity.
4. For an API failure, retain the support reference from the browser, CLI, MCP's `error.reference`, or HTTP's `X-HQ-Support-Reference`. Inspect the receipt or saved revision before retrying the same refresh or event ID. An error reference alone cannot tell you whether a write committed.

An initial observation, unchanged evidence, and missing historical comparisons have different meanings. Activity retains source attribution after receipt expiry. If scheduling is overdue, check the latest progress with the server time and allow for bounded queue draining. Hosted collection continues after the browser closes.

## Telemetry privacy

Production records allowlisted application events. Automatic invocation logs, traces, and Issues capture are disabled. The release requires `observability.redact_query_string: true` and rejects extra telemetry destinations. [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) and [query redaction](https://developers.cloudflare.com/cf/projects/config-explorer/).

A hosted probe on 2026-11-11 found a GitHub webhook signature in native invocation metadata. Console-only logging kept the failure reference, operation, classification, status, and timing while excluding synthetic header, body, and query markers.

Verify the serving deployment before registering a live GitHub App.

1. Read back the serving version's logging policy. Use non-secret test markers in a signature header, callback query, and request body.
2. Inspect persisted records, failure paths, and exports. Confirm the markers are absent and the support reference, status, and timings are available.
3. Check Access, WAF, proxies, and request tracing independently. Worker query redaction leaves paths, custom messages, and exceptions visible. Keep secrets out of these fields and restrict log access. See [log volume and retention](cloudflare-capacity.md#cloudflare-free-plan-compatibility).

## Find the corresponding logs

Inspect the exact serving Worker with Cloudflare Fleet first. In Workers Observability, enumerate available fields, then filter the relevant time window by the Worker and one of these application fields:

| Application event | Correlation and interpretation |
| --- | --- |
| `hq.request.failed` | `reference`, bounded `operation`, HTTP `status`, safe `classification`, and elapsed time |
| `hq.monitoring.targets.limited` | `reference`, `workspaceId`, `connectionId`, inspected page and target counts, elapsed time, and the stopping reason identify a bounded search that can continue; target URLs and search text are excluded |
| `hq.github.repository.started` | `refreshId`, `repositoryId`, `sourceId`, `workspaceId`, and server-generated `runId` identify the claimed attempt |
| `hq.github.repository.completed` | The same identities plus collection status, `receiptRecorded`, `evidenceStored`, `capacityLimited`, and diagnostic counters; incomplete collection can occur inside an otherwise successful Worker invocation |
| `hq.github.batch.completed` | `runId`, scheduled/background trigger, processed count, elapsed time, and stop reason |
| `hq.push.interrupted` | Pending workspace notifications were retained for retry; the warning contains no record bodies, identities, or exception text. Check the Durable Object binding, D1 outbox and scheduled repair before assuming an open socket is up to date |
| `hq.secrets.cleanup.interrupted` | Expired encrypted input may remain in private staging; inspect scheduled maintenance and D1 recovery. Input expiry still prohibits use, and collection is attempted independently |

Events use `schemaVersion: 1`. Check platform aggregate analytics for CPU, request volume, and resource-limit outcomes. Application timings measure elapsed time. A start without a completion can follow abrupt termination. Correlate the receipt and platform outcome before diagnosing the cause.

| Batch stop | Interpretation |
| --- | --- |
| `item_limit` | The scheduled slice used its item allowance. Check the queue for remaining work. |
| `time_limit` | Too little time remained to safely start another repository. |
| `drained` | No eligible item was available. Cooldowns, claims, or disabled authority can still leave queued work. |

Batch summaries cover setup, scheduling, collection, and final recovery. Setup failures produce a failed summary with no processed items.

Application logs accept only a typed, runtime-validated field allowlist. They omit tokens, credential references/digests, authorization and cookie headers, request/response bodies, repository names, provider URLs, branch names, commit messages, raw exceptions, and stack traces. Unexpected runtime/network errors are not mislabeled as request-limit failures. Do not paste raw platform log records into Activity or support messages; use the reference, fixed classification, and relevant counters. Diagnostic logging failure must never change whether an operation is accepted.

For account discovery, filter by `hq.github.account`. Each claimed check records a correlation ID, elapsed time, and outcome. A failed check keeps the previous coverage date. Inspect **Overview** for access changes. Review the connection again after membership, grant, or source changes. Transient failures retry after the lease and provider cooldown.

## Recovery by outcome

- Permission or feature unavailable: review the selected repository and existing read-only grant; do not infer a clean scan or broaden permissions automatically
- Credential rejected or configuration invalid: an owner must repair the configuration using the protected secret boundary and documented rotation sequence
- Provider cooldown: honor the persisted retry deadline shared by identical credentials; repeated manual retries do not bypass it
- Page/request limit: counts are lower bounds; inspect workload and capacity policy before increasing the bound
- Response-size, malformed response, or invalid pagination: preserve the safety boundary and diagnose the provider response in an appropriately protected environment
- Timeout, interruption, or unexpected failure: inspect the correlated invocation and receipt, then allow leased work to recover or explicitly retry terminal work
- Overdue scheduling: verify the exact deployed handler and Cron configuration, credentials, source eligibility, and batch diagnostics before changing cadence

Do not restore an older passing observation merely to clear an error. Follow the [GitHub recovery contract](github-evidence.md) and preserve source revisions, authorization checks, leases, attempt limits, and credential cooldowns.

## Cloudflare Free-plan compatibility

Check the [capacity reference](cloudflare-capacity.md) to see which operations require Workers Paid.

- <span id="other-reads-and-writes"></span>[Read and write costs](cloudflare-capacity.md#other-reads-and-writes)
- <span id="dependency-maintenance-and-hook-setup"></span>[Dependency maintenance and Hook setup costs](cloudflare-capacity.md#dependency-maintenance-and-hook-setup)
- <span id="hosted-capacity-verification"></span>[Measure a hosted installation](cloudflare-capacity.md#hosted-capacity-verification)
- <span id="dependabot-timeline-resource-bounds"></span>[Dependabot timeline limits](cloudflare-capacity.md#dependabot-timeline-resource-bounds)
