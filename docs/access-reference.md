---
title: Identity setup and recovery
description: Bootstrap an owner, authenticate a client, or recover a workspace after losing access.
---

# Identity setup and recovery

Use these procedures when administering an installation or connecting a client. To invite someone to an existing workspace, open [workspace access](access.md#give-someone-access).

## First-owner setup

Use this once, on an empty database.

1. The deployment operator verifies the intended owner's Access subject, issuer, and application audience independently of the display name.
2. Set `INITIAL_OWNER_SETUP` outside source control. Supply `setupId`, `workspaceId`, `workspaceName`, `ownerSubject`, `issuedAt`, and `expiresAt`. Use command-schema identifiers and ISO UTC timestamps. The permit can last at most one hour.
3. The named owner signs in, checks the workspace, account, and expiry, and accepts. `setup_status` returns the fingerprint to that account. `setup_apply` requires the same fingerprint and saves the workspace, owner, journal entry, and installation receipt together. An identical retry returns the same result.
4. Remove the permit and verify sign-in on the protected deployment.

Keep the installation receipt. If the database already contains application data or an owner has lost access, use [lost-access recovery](#lost-access-and-recovery).

## Shared commands and transport

Account commands are `setup_status`, `setup_apply`, `invitations_mine`, and `invitation_accept`. Workspace commands are `members_list`, `member_update`, `member_remove`, `invitations_list`, `invitation_create`, and `invitation_revoke`. Use `npm run cli -- schema <command>` to inspect their exact fields. The HTTP command endpoint and both MCP transports expose the same service methods and validation.

Use `repository_access` with `workspaceId` and `repositoryId` to inspect operation permissions and enrolled GitHub sources. It checks current HQ membership and credential scopes without contacting providers. Publisher and reporting identities cannot use it. Results are bounded by `SOURCE_LIMITS.SOURCES` and `REPOSITORY_ACCESS_LIMITS.RESPONSE_BYTES`.

### Machine credential prefixes

| Prefix | Credential | Scope |
| --- | --- | --- |
| `hqa_` | Automation | Workspace, owner, and Reader or Reporter profile |
| `hqp_` | Local publisher | Workspace, owner, enrolled source and repositories |
| `hqu_` | Personal access token | Explicit workspace grants, limited by the owner's role in each |

A prefix identifies the credential class. HQ looks up its digest and checks current authority, including expiry and revocation. See [automation access](automation.md).

### Human sign-in

For the CLI or stdio MCP, load your short-lived Cloudflare sign-in session into `HQ_ACCESS_TOKEN` through protected environment configuration. Clear `HQ_TOKEN`, `HQ_ACCESS_CLIENT_ID`, and `HQ_ACCESS_CLIENT_SECRET`. The client sends the session as a `CF_Authorization` cookie to the configured HQ origin. Keep the token out of arguments, URLs, and logs. Verify the human sign-in path during an approved deployment rehearsal. [Cloudflare application token](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/).

Loopback development suppresses supplied credentials. Remote clients reject conflicting credential modes, insecure destinations, and redirects. An expired human session requires sign-in. An invalid bearer or a credential that lost authority cannot fall back to a human session. For unattended clients, use [hosted transport](automation.md#hosted-transport).

## Lost access and recovery

If an Owner can sign in, verify the replacement account's Access subject, invite it, then remove the obsolete membership. A matching email alone cannot establish identity after an account is re-created.

When every Owner has lost access, recovery requires a deployment operator.

1. Pause writes and take a private database backup. Verify the target database, workspace, and replacement signed subject.
2. Prepare a transaction that grants the replacement Owner access, records the actor and reason, and revokes obsolete credentials and pending invitations. Reconcile membership generations and retain the setup receipt and production identity checks.
3. Test the repair against an isolated restored database. Obtain explicit production approval before applying it.
4. Verify sign-in, least privilege, and revocations before reopening traffic. A restore can revive old credential digests and invitations. See [hosting recovery](hosting.md#recovery-rules).
