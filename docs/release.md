---
title: Offline release artifacts
description: Build a reviewed production artifact and preserve compatible recovery.
---

# Offline release artifacts

Use `npm run deploy` to update an existing installation. To inspect a deployment profile or build and verify a portable artifact offline, use `npm run release --`. The default `npm run build` uses a placeholder database for development checks.

## Deploy an existing installation

Use the latest Node.js 22.x release. Start from a clean committed checkout with Git and Python 3 with `sqlite3`. Install the locked dependencies and Chromium, save the absolute path to the reviewed profile, and rehearse the build locally.

```sh
npm ci
npm --prefix site ci
npx playwright install chromium
npm run deploy -- --save-profile /absolute/path/production-profile.json
npm run deploy -- --dry-run
```

The dry run runs `npm run check`, tests the portable runtime, verifies the profile-specific artifact, and prepares the Wrangler upload locally. After approval for the installation's migration and upload, run the live command.

```sh
npm run deploy
```

To override the saved path once, pass `--profile /absolute/path/other-profile.json` and supply smoke credentials from the environment. Application and docs deployments report the active check and elapsed time on stderr. Full output goes to the private run log.

**Live credentials.** Set `CLOUDFLARE_API_TOKEN` for the profile's account. It needs to inspect Workers, Custom Domains, deployments, and Access applications, export and migrate the selected D1 database, and upload the Worker.

For the authenticated smoke check, supply a signed-in human `HQ_ACCESS_TOKEN` or a read-scoped `HQ_TOKEN` with `HQ_ACCESS_CLIENT_ID` and `HQ_ACCESS_CLIENT_SECRET`. A Reporter cannot read the session. Keep values out of arguments and config files.

**Saved settings.** The wrapper reads `${XDG_CONFIG_HOME:-$HOME/.config}/hq-deploy/config.json`. Use absolute XDG paths and private, user-owned CLI storage directories.

| Setting | What to supply |
| --- | --- |
| `profile` | Absolute path to a size-limited regular file. Symlinks are rejected. |
| `keychain` (optional, macOS) | Set `path` and `account`. Name the existing items with `tokenService`, `accessClientIdService`, and `accessClientSecretService`. |

With neither HQ environment token set, macOS can read the named items using `/usr/bin/security`. Existing access rules and locking policy apply. Other platforms use environment credentials. Restore credentials before deploying.

The live wrapper performs these checks in order.

1. Verify hostname ownership, the existing Worker and D1 database, disabled alternate ingress, and Access coverage. Test anonymous denial and the authenticated shell, health, and workspace session.
2. Export D1 privately. Restore the export into isolated SQLite and local D1, compare rows in every exported application table, apply the packaged migrations locally, and check integrity and foreign keys.
3. Recheck source, profile, artifact, and target. Apply ordered remote migrations, then upload the sealed configuration with `--keep-vars` and a unique version tag.
4. Confirm the tagged version serves all traffic, compare secret names and non-secret variables, and repeat the hosted checks. For resource creation, bootstrap, hostname attachment, Access changes, or credential grants, follow the [hosting gates](hosting.md).

Find the private export, rehearsal state, check logs, and `receipt.json` under `${XDG_STATE_HOME:-$HOME/.local/state}/hq-deploy/<run-id>/`. The receipt records target and source identities, digests, previous and uploaded versions, stage status, and timings. `wrangler-failure.json` can include known migration filenames, numeric provider error codes, and classified errors. Back up exports privately. They cover only writes through the snapshot time. Wrangler's cache stays outside the sealed artifact.

| If deployment stops | What to inspect before acting |
| --- | --- |
| A check failed | Read the failure stage in `receipt.json` and the named local log. |
| Migration or upload timed out | Inspect the selected D1 database and serving version before retrying. A nonzero exit can follow an accepted write. |
| Smoke failed after upload | Check the uploaded version recorded in the receipt. Use a schema-compatible code recovery artifact if needed. |
| The target lock remains | Inspect its PID and receipt. Remove that exact lock only after establishing that no deployment is active. |

Deployments consume D1 operations for exports and migrations and ordinary requests for smoke tests. Static uploads retain the docs site's Free-plan file limits. See the [application's Workers Paid requirement](cloudflare-capacity.md#cloudflare-free-plan-compatibility).

## Profile and review

Start from `fixtures/release-profile.json` outside the checkout. That file contains synthetic identifiers for isolated tests, not resources to deploy. Replace every identity with a reviewed candidate account, Worker, database, intended hostname, Access issuer, and application audience. Identify the retained Worker and database too: candidate and retained identities must differ. `scheduledCollection` is an explicit boolean; enabled collection uses the fixed application schedule. Prefer disabled collection while verifying a candidate.

Declare only reviewed private services. The generated list must match the profile exactly, with unique binding names. HQ and its retained predecessor are invalid service targets. Profiles exclude secret values, arbitrary routes or bindings, named environments, custom entrypoints, and preview ingress.

| Profile field | Service binding example | Independent credential catalog |
| --- | --- | --- |
| `hookrelayBindings` | `{ "binding": "HOOKRELAY_PRIMARY", "service": "<provider-worker>" }` (`HOOKRELAY_` prefix) | `HOOKRELAY_CREDENTIALS` selects the workspace-scoped bearer by provider reference. [Hooks](hooks.md) |
| `monitoringBindings` | `{ "binding": "MONITORING_PRIMARY", "service": "<provider-worker>" }` (`MONITORING_` prefix) | `MONITORING_CREDENTIALS` grants scoped Endpoint Monitor operations. Omitting the optional bindings field preserves existing profile fingerprints. [Monitoring](monitoring.md) |

The profile records hostname intent but never attaches that hostname. An Access issuer/audience configures application verification; it does not create an Access policy or protect static assets at the edge. Verify the separate Access application and its coverage before exposing the candidate.

The optional `workspacePush` boolean enables exactly the `WORKSPACE_EVENTS` binding and SQLite-backed `WorkspaceEvents` class migration. Omitting it does not inherit the development binding; the browser uses fallback refresh. Generated class names, bindings, and migrations must exactly match the reviewed profile. Enable it for the live dashboard after installing compatible write-count checks and the notification migration. See [push deployment and recovery](push.md) for mandatory ordering and rollback constraints.

```sh
npm ci
npm run check
npm run release -- inspect --profile <profile.json>
npm run release -- build --profile <profile.json> --review <profile-fingerprint> --output <new-artifact-directory>
npm run release -- verify --artifact <artifact-directory> --review <profile-fingerprint> --digest <artifact-fingerprint>
```

The output directory must not exist, and its parent must exist. Keep profiles and artifacts outside tracked source. Save the profile fingerprint and the build's artifact fingerprint separately from the artifact. `inspect` validates shape and review binding, not the existence or ownership of Cloudflare resources. Neither fingerprint grants deployment permission.

The build typechecks unchanged source, disables remote development bindings, and excludes the shell API token and inherited environment selection. The reviewed profile supplies the release bindings. Packaging checks the Cloudflare Vite plugin's build output against the approved account, release mode, Worker configuration, and single-module manifest. It copies the module and static assets into the artifact and verifies the portable Wrangler configuration separately. Deploy only from the verified artifact.

| Artifact check | What to verify |
| --- | --- |
| Contents and integrity | Package the Worker, assets, migrations, portable Wrangler configuration, and checksum manifest. The saved digest covers the manifest. Verification rejects changes, extra files, symlinks, private paths, recognized credentials, development identity code, and mismatched browser headers. Trust in the build machine and review for other secrets remain separate. |
| Source maps | Require `upload_source_maps: false`. CI runs `npm run test:release` to verify the package, check for Worker maps and dangling references, and exercise authenticated local reads. [Cloudflare source-map defaults](https://developers.cloudflare.com/workers/observability/source-maps/) |
| Execution limits | The exact ceilings of 2,000 ms CPU and 1,000 subrequests per invocation require the Workers Standard usage model. [Capacity evidence](cloudflare-capacity.md#cloudflare-free-plan-compatibility) |
| Logging | Require structured Workers Logs and query-string redaction. Automatic invocation logs, traces, Issues capture, and extra telemetry destinations are disabled. Check application messages and independent Access/WAF logs before using real callback codes. [Diagnostic privacy checks](diagnostics.md#telemetry-privacy) |

Rebuild artifacts that omit required settings. Editing a sealed artifact invalidates its digest.

CLI results go to stdout and diagnostics go to stderr. Exit statuses are `0` for success/help, `1` for runtime or artifact failure, `2` for usage/profile/review errors, and `3` for missing build dependencies. A failed build can leave an incomplete output directory for inspection; choose a new destination when retrying. Do not deploy concurrently with a build or edit its source while it runs.

## Migration recovery

Apply the migrations below in packaged order. Before each production migration, export the selected database privately and restore-test the migration against populated, isolated data. During code rollback, retain the migrated schema, journal, and compatible readers and writers. A code rollback cannot undo a provider action. Each section lists the additional requirements for that feature.

## Goal lifecycle recovery

`0021_goal_lifecycle.sql` allows `paused` and `cleared`. Preserve original goal IDs, statuses, journal ordering, push cursors, and the recreated goal triggers. Reload clients so they recognize both statuses.

## Project recovery

`0022_projects.sql` and `0023_project_resources.sql` introduce project ownership and resource associations. Preserve stable IDs, explicit links, immutable Activity attribution, and monotonic change cursors. Reload clients after migration. For duplicate identities and legacy metadata initialization, see [project recovery](projects.md#recovery).

Restore-test `0024_project_transfers.sql` with populated project and repository history. Verify globally unique repository identity, structural revision clocks, transfer receipts, and historical context in the source workspace. After a move, older writers that require the repository and its historical records to share a workspace are incompatible. Keep the transfer-aware writer or repair forward. [Transfer recovery](project-transfers.md#storage-bounds-and-recovery)

## Provider credentials and Secrets recovery

Apply `0025_provider_credentials.sql` and install the independently backed-up `PROVIDER_CREDENTIAL_KEYS` keyring through the deployment's private secret workflow before enabling setup. Preserve secret bindings and deployed variables with Wrangler's `--keep-vars`. Keep keys outside the release profile. [Credential custody and key rotation](secrets.md#encrypted-provider-credential-custody)

Retain the credential table, review receipts, revisions, connection invalidation, notification triggers, and keys for each retained export. A restored record may revive a retired grant. Reconcile upstream revocations before reopening writes. The database cannot recover a lost key, and deleting ciphertext does not revoke the upstream token.

For Cloudflare operations, preserve private transient input, whole-Worker deployment evidence, indexed submission markers, and indeterminate outcomes. Reconcile each receipt against its original provider. A code or database rollback cannot reverse a deployment or recover a deleted supplied value.

## GitHub scanner requirements recovery

The optional `githubSecurity` expectation map requires compatible readers and writers but no D1 migration. Deploy them and reload clients before saving scanner choices. Omitting the map at enrollment requires all scanners. Omitting it on update preserves the saved map, as do existing bulk presets. Older strict schemas cannot read these choices. Repair forward while preserving the expectations and original evidence.

## GitHub Activity recovery

`0026_github_activity.sql` adds nullable journal references and bounded per-repository change comparisons. Preserve the journal, refresh records, insertion order, and push cursors together. Leave older events unattributed. When a linked receipt expires, keep the original Activity entry and reference.

## Repository overview recovery

`0027_repository_context.sql` replaces the Secrets connection notification triggers to include the association topic. Retain those triggers and immutable GitHub repository attribution. Source edits and receipt expiry leave historical repository links intact. A compatible older UI can read the additive metadata without a backfill or new binding.

## Release evidence recovery

`0028_release_evidence.sql` adds a per-enrollment release cache, shared credential-hash read budgets, and source notifications. Deleting an enrollment cascades its cache. Preserve budgets and the notification trigger, and recover the read credential through its separate protected store. Older compatible code can ignore the cache.

## Pull-request and issue context

`0029_repository_work.sql` adds a per-enrollment work cache and source notifications. Preserve the table, trigger, shared credential read budget, and cooldowns during rollback. An older reader can ignore the cache. Restore read credentials separately.

## Fleet discovery recovery

`0030_fleet_discovery.sql` adds GitHub identity bindings, including for metadata-only repositories, and retains the latest discovery per source. Preserve the before-move trigger that clears the old workspace's credential-backed identity. Connection and repository removal also clear derived identities.

Apply `0051_github_account_sync.sql` before account imports. Scheduled profiles run evidence collection each minute and check one due account on a separate five-minute trigger. Both triggers are absent when scheduled collection is disabled. Restore the account settings, approved baseline, last successful scan, and source revisions together. Before resuming scheduled work, check owner access, grants, and automatic enrollment choices. Missing access requires a new review.

Keep applied `fleet.reconcile` plans and receipts with their metadata and source revisions. Check the original IDs before retrying uncertain work. Recollect restored caches before relying on them, and recover GitHub credentials separately. [Fleet enrollment](fleet-enrollment.md)

## Operational coverage recovery

`0031_operational_coverage.sql` adds repository read leases, shared workspace budgets, and connection operation epochs. Preserve the triggers that invalidate coverage when links, connection authority, or Monitoring operations change. Retain the before-move trigger that removes old workspace leases.

Keep the original expiry on restored coverage and collect a new observation before treating it as current. Reload clients after the schema upgrade. Repair forward if an older reader would discard the evidence and display only a health label.

## Hook routing recovery

`0032_hook_policy_coverage.sql` invalidates connection epochs and retained coverage when routing operations begin or change status. Preserve the triggers, routing plans, secret-free provider reviews, operation intent, and immutable Activity context. Distinguish routing receipts from delivery retries and reconcile uncertain acceptance against the original provider identity before any resubmission. [Hookrelay activation and authority recovery](hooks.md#provider-deployment-boundary)

## Dependency maintenance recovery

`0033_dependencies.sql` adds a derived per-enrollment cache. Preserve its source notification trigger, shared contextual-read budget, reviews, and operation history. A prepared review alone does not establish a provider write. [Dependency recovery](dependencies.md#hosted-recovery)

Apply `0034_repository_credentials.sql` and `0035_dependency_candidates.sql` before repository writes or PR-head inspection. Restore-test encrypted values with the independent keyring and verify settings, identities, revisions, and push triggers. Retain purpose-aware credential readers, recorded phases, immutable reviews, and bounded read-only reconciliation. Keep the PR-head cache separate from default-branch evidence and retain its enrollment cascade and notification trigger. Configure a dedicated repository token only after approval. Keep collector and Secrets grants scoped to their own operations.

## Dependabot schedule recovery

`0041_dependabot.sql` adds a bounded per-enrollment cache of normalized schedule data with an enrollment cascade and source notifications. Compatible older code can ignore it. An authorized source can re-inspect the cache.

Retain actor-bound plans, the schedule operation kind, operation phases, uncertain outcomes, and the repository-credential keyring. Reconcile unsettled operations with compatible code and the original credential identity before rollback. Keep schedule and dependency override reviews distinct. If a branch or PR exists, inspect its recorded GitHub identity before editing or closing it.

## Project containment recovery

`0036_project_containment.sql` fails atomically if any repository or saved Hookrelay, Monitoring, or Secrets resource association lacks a project. Assign each affected record to a valid project in its workspace, then retry the ordered migration. A failed attempt adds neither the import receipt column nor the enforcement triggers.

After migration, inserts and updates require project ownership. Format version 2 imports create projects and their repositories in one reviewed transaction. Version 1 projectless manifests are incompatible. Keep enforcement triggers, import project counts, and compatible writers. Leave any writer that submits null ownership offline.

## Browser policy

Static assets and Worker responses share a restrictive Content Security Policy, no framing, no referrers, MIME sniffing protection, restricted browser permissions, and HTTPS transport policy. Scripts load only from the application's origin with no inline-script or eval exemption. Styles permit inline declarations for the component library. Fonts are bundled locally. API responses use `no-store`; static assets require private revalidation. The policy is defined in `shared/security.ts`, with a parity-tested `public/_headers` for assets served before the Worker.

The Cloudflare asset router applies `_headers` to static responses, not responses generated by the Worker. Both paths must be tested on the built package. See [Cloudflare's asset header rules](https://developers.cloudflare.com/workers/static-assets/headers/) and [Vite static asset handling](https://developers.cloudflare.com/workers/vite-plugin/reference/static-assets/).

## Approval boundary

The portable config has no routes and sets both `workers_dev` and `preview_urls` to `false`. Obtain [explicit approval](hosting.md) for deployment, D1 creation or remote migrations, credential grants, Access changes, or hostname handoff.

Immediately before deployment, verify the recorded digest, target account, Worker, D1 database, Access coverage, and rollback target. Run from the artifact directory with its own config. The Vite target is fixed at build time.

## Permanent Reader recovery

Apply `0039_permanent_readers.sql` before issuing a permanent automation Reader. Its credential-table rebuild retains identities, hashes, revocations, indexes, notification triggers, and existing deadlines. Null expiry requires the exact Reader profile and read scope with no publisher or reporter identity.

Use compatible authentication and read guards after issuance. Before reverting to an older version that rejects null expiry, issue and verify finite replacements, then revoke the originals. Recover the independent Access ingress credential through its protected store. Database restoration cannot recover a one-time token value.

## Scheduled Hook coverage and dispositions

Apply `0040_hook_coverage_schedule.sql` before enabling scheduled Hook configuration collection. It stores connection leases and repository cursors. Connection deletion cascades its schedule row. An interrupted lease expires. Compatible older code can ignore the table. Preserve existing evidence timestamps during recovery.

Deploy HQ's compatible snapshot reader before Hookrelay's unresolved-summary and delivery-disposition response changes, then reload clients. Apply the provider's operational-resolution and unresolved-summary migrations under separate deployment approval. Grant `resolve` separately from `read`, `retry`, and `configure`. Retain accepted reviews and receipts and reconcile uncertainty against the original provider identity. Acknowledging a failed delivery preserves its history.
