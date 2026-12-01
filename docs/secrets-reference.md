---
title: Secrets reference
description: Look up provider permissions, private input formats, recovery commands, and workload bounds.
---

# Secrets reference

Use the [Secrets guide](secrets.md) for browser steps. Run `npm run cli -- schema <command>` for CLI/MCP input fields.

## Inventory and management

| Task | Commands |
| --- | --- |
| Connect and inspect | `secrets_connections`, `secrets_providers`, `secrets_connection_save`, `secrets_scopes`, `secrets_inventory` |
| Track desired configuration | `secrets_configurations`, `secrets_configuration_save`, `secrets_configuration_status`, `secrets_configuration_stop` |
| Review or reconcile | `secrets_configuration_plan`, `secrets_configuration_review`, `secrets_configuration_apply`, `secrets_configuration_reconcile`, `secrets_configuration_history` |
| Manage credentials | `provider_credentials_list`, `provider_credential_plan`, `provider_credential_review`, `provider_credential_verify`, `provider_credential_apply` |

Owners enroll allowlisted HQ repositories or Workers. Readers select `entryKind`, `resourceId`, and scope. One active definition owns each exact entry across connection aliases. GitHub uses uppercase secret names and case-insensitive environment names. [Environment identity](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments?apiVersion=2022-11-28) and [runtime precedence](https://docs.github.com/en/actions/how-tos/writing-workflows/choosing-what-your-workflow-does/store-information-in-variables#configuration-variable-precedence)

Follow `nextPage` through pages of up to 30 entries or environments. At GitHub's 100-page bound, `truncated` signals incomplete inventory. A denied read leaves inventory unknown. A 404 requires a separate readable-scope check before recording absence. [GitHub access troubleshooting](https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api)

## Credential storage

| GitHub scope | Fine-grained read permission | Write permission |
| --- | --- | --- |
| Repository or repository-effective organization secrets | Secrets read | Secrets write for repository only |
| Repository or repository-effective organization variables | Variables read | Variables write for repository only |
| Environment secrets and variables | Environments read | Environments write |

Grant a dedicated token the permissions for the intended scope. Organization reads cover entries available to the selected repository. [Actions Secrets API](https://docs.github.com/en/rest/actions/secrets?apiVersion=2022-11-28) and [Actions Variables API](https://docs.github.com/en/rest/actions/variables?apiVersion=2022-11-28)

Deployment-managed `GITHUB_SECRET_CREDENTIALS` descriptors contain `workspaceId`, `name`, positive `revision`, `token`, UTC `expiresAt`, `repositoryNames`, and `writable`. HQ reserves `managed-` for its own records.

Install `PROVIDER_CREDENTIAL_KEYS` through protected deployment input. AES-256-GCM binds each credential to its workspace, identity, provider, revision, name, cutoff, and scope.

```json
{"version":1,"activeKeyId":"key-one","keys":[{"id":"key-one","key":"<canonical base64 of 32 cryptographically random bytes>"}]}
```

Back up the key ring separately from database exports. To rotate, add an active key and re-encrypt records. Verify recovery for every dependent credential and App before retiring old keys. After database rollback, reconcile upstream revocations and HQ authority before reopening access.

## Private input adapters

| Input | Trusted CLI | Local stdio MCP | HQ receives |
| --- | --- | --- | --- |
| Provider token | `credential-input` | `provider_credential_supply` | Token for encrypted custody |
| GitHub secret | `secret-input` | `secrets_supply` | Libsodium ciphertext sealed per destination |
| Worker secret | `secret-run-input` | `secrets_run_supply` | Transient text during execution |

Set `HQ_URL` or pass the global `--url`. Supply an owner-only file, piped stdin (`--input -`), or an inherited variable name. Stdio tools accept the name only. Hosted MCP cannot read the client environment. Keep values and ciphertext out of ordinary arguments and logs.

```sh
npm run cli -- credential-input --workspace <id> --review <id> --fingerprint <fingerprint> --input <private-file>
npm run cli -- secret-input --workspace <id> --review <id> --environment-variable DEPLOY_VALUE
npm run cli -- secret-run-input --workspace <id> --review <id> --fingerprint <fingerprint> --destination <zero-based-index> --input <private-file>
```

Each private POST needs `workspaceId`, a reviewed fingerprint in `If-Match`, live authority, and a bounded version-1 JSON envelope.

| Path | Other query fields | Envelope fields alongside `version` |
| --- | --- | --- |
| `/api/provider-credentials/input` | `planId` | Printable ASCII `token` without whitespace or trailing newline |
| `/api/secrets/input` | `reviewId` | `items` with original `destinationIndex` and sealed base64 `ciphertext` |
| `/api/secrets/transient-input` | `reviewId`, `destinationIndex` | `value` for that pending Worker destination |

Trusted clients check authority before reading input. GitHub client sealing preserves UTF-8 file bytes. Clearing buffers cannot guarantee erasure of memory copies. After interruption, inspect the original receipt. An applied review can return without reading replacement input. [GitHub encryption guidance](https://docs.github.com/en/rest/guides/encrypting-secrets-for-the-rest-api)

## Distribution and recovery commands

| Stage | Action |
| --- | --- |
| Prepare | `secrets_draft` captures destinations, metadata, public keys, and optional source. Seal GitHub input. `secrets_cancel` discards unaccepted staging. |
| Accept | `secrets_apply` accepts the finalized fingerprint for the original actor/credential and creates pending receipts. |
| Execute | `secrets_run` runs one indexed GitHub destination after preflight. Use `secret-run-input` for each Worker destination. |
| Inspect | `secrets_review` or `secrets_history` returns receipts. `secrets_reconcile` observes a destination without writing. |
| Recover GitHub input | Pass `newReviewId` and `acknowledgePossibleOverwrite: true` to `secrets_recovery_plan`. Review and apply the child before execution. |
| Remove source | Pass the distribution fingerprint, `cleanupId`, and `acknowledgeNonAtomicMove: true` to `secrets_cleanup_plan`. Inspect with `secrets_cleanup_review` or `secrets_cleanup_history`. Confirm with `secrets_cleanup_apply` and its fingerprint. `secrets_cleanup_reconcile` reads only. |

**Uncertain writes.** HQ records intent before dispatch. If a lease expires, unsent work stays unsent and submitted work becomes indeterminate. Later presence or absence cannot prove provider acceptance. External writers can race preflight. Only an explicit unapplied 401 with an App credential allows one remint retry.

**Retained input.** HQ allows one recovery child per GitHub destination and up to three links within the original expiry. Changed keys or parent receipts invalidate unexecuted recovery. Accepted-and-observed writes discard staging. The parent keeps its original outcome.

**Removal.** Confirm provider acceptance and observe each destination. The source must have a comparable version, and all target metadata must still match. Preserve journals, reservations, attribution, notifications, and leases during database recovery. Database restore cannot undo a provider write.

## Resource limits

| Workload | Bounds |
| --- | --- |
| Enrollment and tokens | 10 connections/workspace, 100 resources/connection. Five-minute credential plans, 2 KiB tokens, 15-second input deadline. |
| GitHub reads | Two requests per repository/organization page, three for an environment. Each has 15 seconds and 1 MiB. Managed variable apply repeats the baseline, writes at most once, then reads back. |
| Worker reads and writes | Five GETs for inventory, verification, or reconciliation. Preparation adds one settings read. Execution needs six preflight reads, up to one write, and five observation reads. [Worker identity API](https://developers.cloudflare.com/api/resources/workers/subresources/beta/subresources/workers/methods/get/) |
| Drafts | Ten destinations/review, 20 unexpired staged reviews/workspace. Preparation checks a 60-second budget between captures. Uploads allow 900 KiB within 15 seconds. |
| Staging | One-hour expiry. Bounded minute cleanup and backups can retain physical ciphertext longer. |
| Execution | Two-minute workspace lease with 20 seconds left at submission. GitHub needs up to four preflight reads, one write, and four observation reads per destination. |
| Cleanup | Up to 20 unexpired reviews/workspace. Recheck source and up to ten destinations before one DELETE. |
| Client timeout | Metadata 15 seconds, provider reads 75 seconds, preparation 135 seconds, execution/removal three minutes. Timeout leaves the provider outcome open. |

Ten Worker destinations can require 60 external reads in preparation, or 66 with source context. Both exceed Workers Free's 50 external subrequests per invocation. Cleanup preflight can also span eleven resources. Use smaller reviewed batches on Free. Resumable preparation would require a product change. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [HQ's dated Free-plan record](cloudflare-capacity.md#cloudflare-free-plan-compatibility)

HQ accepts up to 128 bindings. Cloudflare permits 64 variables per Worker on Free and 128 on Paid, with 5 KB per value. Each accepted Worker mutation activates a deployment. Client sealing uses no Worker CPU. Maximum-size Free CPU and billable D1 work remain unmeasured.
