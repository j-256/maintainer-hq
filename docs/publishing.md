---
title: Publish local observations
description: Enroll a narrowly scoped publisher and report real checkout facts without a local dashboard server.
---

# Publish local observations

Publish measured checkout facts to HQ from the machine that owns the checkout. The hosted dashboard remains available when that machine goes offline, and its saved observations expire on the source's freshness schedule.

## Enroll a publisher

1. As a workspace Owner, open **Settings > Local publishers > Enroll publisher**. Name the source, select its repositories, choose a freshness window, and save.
2. Open **Credentials**, review the repository list and expiry, and issue a named publisher credential. Save the `hqp_` value to protected storage before closing. HQ stores its digest and reveals the value only at issuance. [Machine credential prefixes](access.md#machine-credential-prefixes)

Operators and viewers can inspect source status. Granting access requires an Owner. At each write, HQ verifies membership, credential validity, source revision, and repository scope. Publisher authority covers observation submission only.

## Submit a report

Set `HQ_URL` to the HTTPS workspace origin and load `HQ_TOKEN` from protected storage. A Cloudflare-protected workspace also needs the Access service token pair. [Hosted transport](automation.md#hosted-transport)

```bash
npm run cli -- schema observations_publish
npm run cli -- call observations_publish --input report.json
```

The producer supplies `workspaceId`, `sourceId`, a stable `reportId`, and an `observations` array. Each observation contains the enrolled `repositoryId`, the real UTC `observedAt`, branch, dirty flag, and measured ahead count. Missing or failed measurements must not be replaced with fabricated clean or zero values. The schema rejects provider health claims, arbitrary payloads, local paths, caller-selected expiry, and repositories outside the source scope. Local checkout facts do not verify GitHub CI, security findings, hooks, or monitoring.

| Report outcome | What to do |
| --- | --- |
| Response interrupted | Retry the same report ID and content to recover the receipt. A retry preserves the original freshness. |
| New measurements | Use strictly newer timestamps for every included repository. HQ accepts the batch atomically and computes expiry from observation time. Delayed observations may already be stale. |
| Limit reached | Respect the request, batch, and workspace limits. Allow at least five seconds between new reports per source. |
| History check | Receipts last seven days. Timestamp ordering still prevents replay of old data. First and changed facts appear in Activity. Unchanged heartbeats do not add journal entries. |

## Change scope or recover a credential

Source settings use revision-aware Save/Cancel. Scope changes affect every credential for the source. Disabling the source expires its observations. Extending freshness or re-enabling the source leaves expired observations stale until a new report arrives. Revoking one credential blocks its future writes and preserves previous observations and other credentials. If a value was lost, inspect the credential list (active first), revoke the affected credential, then issue a replacement.

Use `sources_list`, `source_get`, `source_enroll`, and `source_update` for sources. Enrollment retries use the same source ID. Updates and credential issuance require the reviewed revision. For credentials, use `publisher_credentials_list`, `publisher_credential_issue`, and `publisher_credential_revoke`. Issuance exposes the one-time value on CLI stdout or in the MCP result. Use a trusted client that protects that output.

The loopback preview stores synthetic credentials only in its isolated development database. An explicit bearer header follows the real credential resolver, including revocation; an invalid header never falls back to the development owner. `--dev` continues to use the local owner and never sends `HQ_TOKEN`. No production identity, credential, provider, or scheduler is configured by enrolling a development source.
