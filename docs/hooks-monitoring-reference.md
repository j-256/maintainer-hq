---
title: Hookrelay and Endpoint Monitor reference
description: Configure private provider bindings, look up management commands, and estimate provider work.
---

# Hookrelay and Endpoint Monitor reference

HQ owns workspace connections, repository and project links, and the operation journal. The provider owns configuration, execution, and receipts. Use the [Hooks guide](hooks.md) or [Monitoring guide](monitoring.md) for routine operations.

## Hookrelay

| Task | Shared commands |
| --- | --- |
| Connect and associate | `hooks_connections`, `hooks_providers`, `hooks_connection_save`, `hooks_association_get`, `hooks_association_save` |
| Inspect signals, subscriptions, deliveries, and routing | `hooks_snapshot`, `hooks_signals`, `hooks_subscriptions`, `hooks_deliveries`, `hooks_delivery`, `hooks_configuration`, `hooks_policy_subscriptions`, `hooks_policy_destinations`, `hooks_policy_subscription` |
| Review routing, retries, or dispositions | Use `hooks_policy_`, `hooks_retry_`, or `hooks_resolution_` with `plan`, `get`, `apply`, or `reconcile` |
| Audit coverage and install a selected profile | `hooks_audit`, `hooks_reconciliation_plan`, and `hooks_reconciliation_apply` |
| Install and verify GitHub hooks | `hooks_github_inventory`, `hooks_setup_configuration`, `hooks_setup_status`, and `hooks_setup_` with `plan`, `get`, `apply`, or `reconcile` |
| Manage destinations, subscriptions, and owned hooks | `hooks_lifecycle_configuration` and `hooks_lifecycle_` with `plan`, `get`, `apply`, or `reconcile` |
| Recover an operation | `hooks_history` identifies the kind of receipt to reopen. Reuse the original plan ID and fingerprint. |

For exact inputs, run `npm run cli -- schema <command>`. Reader automation may inspect metadata. Source publishers and activity reporters have no provider management access.

### Audit and repair repository hooks

1. Choose a workspace and an enabled connection from `hooks_connections`. For an owner catalog outside HQ, use [fleet discovery](fleet-enrollment.md#shared-commands-and-bounds) first. Review enrollment separately.
2. Call `hooks_audit` with `workspaceId` and `connectionId`. Supply an optional HQ `repositoryId` for one repository or pass `nextCursor` as `after` until null. Keep the same selection across pages. Optional `profiles` sets an explicit comparison for that scan. Omission respects existing profile subsets. Treat each page as a dated observation. A failed or incomplete row cannot establish absence, even on the last page.

   A row with a non-null `failure` cannot support installation. `outside_scope` means the configured connection excludes the repository. `repository_unavailable` means GitHub rejected its name for the installation. Neither is proof of deletion. Treat `denied` as an unexplained access failure, including when an older provider omits the reason.

3. For a missing profile call `hooks_reconciliation_plan` with a new UUID `reviewId`, the workspace and connection IDs, the page's `connectionRevision`, row `id` as `repositoryId`, row `revision` as `repositoryRevision`, and report `authorityId` and `revision`. Set `audit` to the report's numeric `repositoryId`, `nodeId`, and chosen `profile` (`activity`, `stars`, or `alerts`). Include explicit `sinks` from `hooks_policy_destinations`. Use `resourceId: null` for creation or the existing automatic route ID for reinstallation. The review derives the profile name, events, and delivery filter.
4. Inspect the returned review, then pass `workspaceId`, its `id` as `planId`, and its `fingerprint` to `hooks_reconciliation_apply`. This reuses the durable setup journal. Recover through `hooks_setup_get` and `hooks_setup_reconcile` before retrying any uncertain result. Read `hooks_setup_status` and audit again. Each action is individually reviewed because applying it can advance the shared routing revision.

```sh
npm run cli -- call hooks_audit -i audit.json
npm run cli -- schema hooks_reconciliation_plan
npm run cli -- call hooks_reconciliation_plan -i selection.json
npm run cli -- call hooks_reconciliation_apply -i approved.json
```

Deploy a compatible Hookrelay provider with `github_repository_audit` and audited setup support before using this workflow. The provider checks the exact receiver internally. HQ obtains safe metadata and never receives private URLs. Set GitHub webhook read access for inspection and grant write and provisioning access separately for approved installations. The dashboard requests `repositories_list` once per scan and calls `hooks_audit` once per repository ID, with up to `AUDIT_LIMITS.PAGE` concurrent checks. A rate limit stops new checks while outstanding requests finish. CLI and MCP clients can use the same method for individual progress or keep cursor pagination to reduce HQ requests. A page makes up to `AUDIT_LIMITS.PAGE` provider calls. Each includes a repository lookup, up to three hook pages, and bounded routing queries. Installation repeats the check at review and before applying the change. No scheduled scans are added. Combined CPU and billable D1 usage on Free remain unmeasured. See the [capacity record](cloudflare-capacity.md#cloudflare-free-plan-compatibility).

### Supply private destination settings

Review the metadata first. Put only `workspaceId`, `planId`, and `fingerprint` in a selection file. Submit the private document through a regular, owner-only, non-symlink file or piped stdin. Local stdio MCP provides `hooks_lifecycle_input_file` for files. Hosted MCP accepts metadata only.

```sh
npm run cli -- --url https://hq.example hook-lifecycle-input -i selection.json --private-file destination.json
```

| Private document `type` | Fields |
| --- | --- |
| `discord` | `url` |
| `ntfy` | `topic`, optional HTTPS `server` and `token` |
| `webhook` | HTTPS `url` and `signingSecret` |

The adapter checks the review before reading up to 16,384 bytes. Consumed input returns `submitted:false` without reading replacement values. Only a definite pre-acceptance rejection permits correction. After an uncertain submission, reconcile the saved receipt first. Configuration sends no notification.

### Deploy Hookrelay support

Apply Hookrelay's management and configuration-authority migrations. Quiesce legacy writers, preserve a protected export, verify the exact authority revision and stable provider IDs, and activate online configuration through the provider's reviewed workflow. Use compatible writers for activation, retirement, and rotation. Apply HQ migrations including `0038_hook_setup_coverage.sql`. Deploy compatible HQ response schemas before enabling provider disposition fields.

The release profile's `hookrelayBindings` maps approved `HOOKRELAY_` bindings to exact Worker targets. The private `HOOKRELAY_CREDENTIALS` catalog maps references to `{workspaceId, name, binding, providerId, revision, token}`. Optional `HOOKRELAY_CREDENTIALS_ADDITIONAL` uses the same format. Primary references/tokens take precedence on collision. Preserve old references for unresolved receipts. Grant `read`, `retry`, `resolve`, `configure`, provisioning, custody, and upstream authority only as needed.

### Estimate Hookrelay costs

First-page polling uses authenticated HQ and provider CPU plus bounded D1/KV reads. Reviews write HQ and provider records. A retry also uses the delivery queue, storage, and attempts. `HOOK_LIMITS` and `HOOK_POLICY_LIMITS` bound per-request work. The lifecycle bridge uses existing D1 and a service binding. Worker Standard billing combines CPU across a binding without a separate request fee. Combined Free-plan CPU and billable rows remain unmeasured. [Service binding pricing](https://developers.cloudflare.com/workers/platform/pricing/#service-bindings) and [HQ Free-plan record](cloudflare-capacity.md#cloudflare-free-plan-compatibility)

## Monitoring

| Task | Shared commands |
| --- | --- |
| Connect | `monitoring_connections`, owner-only `monitoring_providers`, `monitoring_provider_check`, and `monitoring_connection_save` |
| Read evidence and configuration | `monitoring_snapshot`, `monitoring_configuration`, `monitoring_targets`, `monitoring_target`, `monitoring_incidents`, `monitoring_incident` |
| Run or recover a diagnostic | `monitoring_probe` with the same request ID and exact inputs to recover |
| Change configuration or triage | `monitoring_configuration_plan`, `monitoring_triage_plan`, `monitoring_apply` |
| Inspect and recover | `monitoring_review`, `monitoring_reconcile`, `monitoring_history` |

For `monitoring_provider_check`, pass the `workspaceId` and an approved `providerRef` from `monitoring_providers`. The check makes one private snapshot request with a 15-second deadline. It returns the read time, target count, runtime and schedule flags, and granted capabilities. It does not create a connection, submit target URLs, or run probes.

For `monitoring_targets`, use `search`, `status` (`all`, `attention`, `passed`, `unobserved`), optional workspace-local `repositoryId`, and the original provider cursor. Start with a null cursor after changing a filter. Each scan stops at matches or its page/time bound and returns the continuation and counts inspected.

### Deploy Monitoring support

Apply Endpoint Monitor's remote-configuration, management, and bounded run-status migrations, preserve its executing configuration, then apply HQ's association and Monitoring migrations. The release profile's `monitoringBindings` maps approved `MONITORING_` bindings to exact Workers. The private `MONITORING_CREDENTIALS` catalog has the same descriptor fields as Hookrelay's. Set provider-side identity, revision, workspace, expiry, and needed `read`, `probe`, `configure`, or `triage` grants. Deploy compatible clients before enabling `probe`.

Both integrations call the selected private binding at `POST /admin/api/v1` with their own credential headers. Providers retain token digests. Keep values out of command arguments and release profiles. Verify the binding, Access placement, denied unauthorized requests, and real read-only metadata before enabling writes. Code rollback leaves provider configuration and accepted effects in place. Preserve compatible artifacts, private backups, and credentials.

### Estimate Monitoring costs

Endpoint Monitor retains up to 120 scheduled-minute snapshots, each with at most ten outcomes and a 16 KiB cap. At one completed run every minute, the provider changes at most 1,440 aggregate snapshots per day, including disabled runs with storage. This projects logical writes. D1 billable rows, indexes, incident and notification work, analytics, and retention require separate measurement.

Filtered target pages add one provider call per scanned page plus bounded HQ association reads. `MONITOR_LIMITS`, `TARGET_SCAN_PAGES`, and `TARGET_SCAN_MS` bound individual requests. No continuous success log is written. Combined authenticated CPU, D1 billing, and maximum workload on Free remain unmeasured. [HQ limits and Paid requirements](cloudflare-capacity.md#cloudflare-free-plan-compatibility)
