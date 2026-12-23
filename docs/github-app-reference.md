---
title: GitHub App deployment reference
description: Configure registration, protect callback traffic, and check measured App workloads against hosting limits.
---

# GitHub App deployment reference

## Deployment settings

Apply HQ migrations in order and preserve a protected database backup and separately recoverable encryption key ring. [Hosting](hosting.md) and [credential storage](secrets-reference.md#credential-storage)

| Setting | Required value |
| --- | --- |
| `GITHUB_APP_DEPLOYMENT_ID` | Stable identifier used for encrypted-material bindings and installation quota identity |
| `GITHUB_APP_ORIGIN` | Exact HTTPS HQ origin without path, query, or fragment |
| `GITHUB_APP_SETUP_PERMITS` | Bounded JSON list of temporary or permanent setup permits |
| `ACCESS_ISSUER`, `ACCESS_AUDIENCE` | Verified human identity boundary matching each permit |
| `PROVIDER_CREDENTIAL_KEYS` | Protected encryption key ring |

Changing the deployment ID can make existing encrypted material unreadable.

### Designate a GitHub App administrator

1. Verify the human account's authenticated `subject`, exact `issuer`, and exact `audience` against the deployment. The account must own the workspace named by `administrativeWorkspaceId`. Machine credentials cannot use a setup permit.
2. Configure the permit in the deployment's protected `GITHUB_APP_SETUP_PERMITS` list. Preserve other entries. Give it a unique `id`, a positive integer `revision`, the identity and workspace fields above, and an explicit `expiresAt`. Use an ISO UTC timestamp for temporary access or the literal string `"never"` for a permanent designation. A missing or null expiry invalidates the list. Deploy support for permanent permits before adding one. Remove those entries before rolling back to a version that requires timestamps.
3. Sign in as the designated owner and open **Settings > GitHub evidence > Authentication > Manage deployment Apps**. Confirm the registration list loads. A permanent designation survives sign-in renewal. Each setup review, grant offer, and registration attempt still expires. GitHub installation permissions and workspace grants remain separate.
4. To end access, remove the permit from the deployment. The designated owner can also revoke the exact permit through `github_app_setup_permit_revoke` with `workspaceId`, `permitId`, and `revision` before removal. HQ records the revocation and rejects that revision even if an older configuration is restored. Losing workspace ownership blocks setup while the account lacks that role. Accepted grants keep their own terms.

## Lifecycle ingress and authority

Allow GitHub to reach only `POST /api/github-apps/events/<registration-id>` without a user session. Verify bounded raw bytes with HMAC-SHA256 before parsing. Signed installation deletion invalidates grants for that numeric App and installation, including duplicate local registrations. Delayed additions cannot reactivate grants. Imports need matching webhook material for lifecycle ingress.

Keep manifest ceremony and callback behind verified human authentication. Disable query capture for `/api/github-apps/manifest/callback` across proxies, Access, request logs, and tracing. Exclude private bodies and Authorization headers everywhere. The release requires request-query redaction and disables automatic tracing/Issues capture. Verify serving-version policy and deployed logging with synthetic callback probes. [Telemetry privacy](diagnostics.md#telemetry-privacy)

Read authority has a sixty-second maximum age and never extends a grant or credential's expiry. Effects recheck target-specific authority after recording intent. Source, membership, grant, key, and authority revisions bind acceptance. A confirmed acknowledgement survives a later authority change. Follow-up evidence can remain unverified. Only an explicit unapplied 401 permits a single App-token remint retry under the same inputs and deadline.

Review diagnostics by correlation ID, provider stage, HTTP status, and scope. For rejected installation-token scope, verify selected repositories and permissions. For live qualification, use specifically approved test Apps, repositories, Workers, and isolated sinks. Test actual manifest return, public/private repository reads, out-of-installation watchlist behavior, and delivery under applicable authority. Fixture coverage cannot establish live permissions or deployed CPU.

## Resource limits and Free-plan compatibility

HQ reads up to 100 repositories per installation page and per workspace grant. GitHub can include full repository objects in both the inventory and installation token responses. HQ caps each inventory page, its metadata token response, and multi-repository token responses at 1 MiB. Ordinary App responses, including single-repository token responses, retain a 256 KiB limit. Larger responses fail closed. Review the installation scope before retrying.

The 2026-11-10 limit check found that Workers Free allows 50 external subrequests and 10 ms CPU per invocation. Paid defaults to 10,000 external subrequests. D1 allows 50 queries per Free invocation, 1,000 on Paid, and 100 bound parameters per statement. A D1 batch counts as one API call while its statements and trigger work still consume database resources. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

The measurements below use local D1/services, generated RSA keys, one installation, immediate responses, and no cooldowns or concurrent changes. They exclude complete outer HTTP authentication, deployed CPU, and billable rows. Run the following command to reproduce the `APP_RESOURCE_` records.

```sh
npx vitest run test/github-app-migration.test.ts test/github-app-discovery-authority.test.ts test/github-app-write-paths.test.ts --reporter=verbose --silent=false
```

| Scenario | D1 calls / statements | Provider requests | Crypto work |
| --- | --- | --- | --- |
| Cold single-repository credential resolution | 20 / 20 | 3, including metadata and operation-scope mints | 3 RSA signatures, 2 decryptions, 9 digests |
| Warm identical resolution | 13 / 13 | 0 | 3 digests, no signature or decryption |
| Fresh-effect resolution after warm read | 16 / 16 | 2 authority requests with a cached operation token | 2 RSA signatures, 1 decryption, 7 digests |
| Cold discovery authority for 100 accepted repositories | 513 / 513 | 2 | Shared installation verification and exact-set metadata mint |
| Warm discovery authority for that set | 311 / 311 | 0 | Local scope checks and authority identity digests |
| Dependency PR preparation, including fresh evidence | 133 / 136 | 10 | Credential and authority work included |
| Dependabot PR preparation, including fresh evidence | 150 / 154 | 10 | Credential and authority work included |
| Dependency PR execution through confirmed receipt | 500 / 514 | 23, including 7 mints and separately fenced Git effects | Fresh checks before each effect |
| Dependabot PR execution through confirmed receipt | 500 / 514 | 22, including 7 mints and separately fenced Git effects | Fresh checks before each effect |

Large discovery and the measured PR workflows exceed Free's D1 invocation limit and require Paid with this execution model. Smaller grants reduce discovery work. Supporting those PR operations on Free would require resumable phases or batching that preserves authorization and intent checks. Switching to a manual token alone cannot guarantee compatibility. [Secrets limits](secrets-reference.md#resource-limits)

Production requests a 2,000 ms CPU ceiling, a Paid setting. Maximum-size App workloads and shared scheduled reconciliation have no verified deployed CPU measurement. Measure Worker CPU, D1 rows, and request totals on an approved isolated deployment.

App tokens are opaque with a 16 KiB input ceiling. Maximum real token/header sizes across repository sets and deployed ingress are unverified. [GitHub installation-token change](https://github.blog/changelog/2026-10-02-stateless-github-app-installation-tokens-rolled-out/)
