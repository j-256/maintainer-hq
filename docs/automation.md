---
title: Automation
description: Connect a scoped agent or script without granting owner authority.
---

# Automation

In **Settings > Automation**, a workspace Owner can issue a credential for one agent or script. Its scopes are limited by the issuing member's live role. Removing the member revokes their credentials permanently, even if they rejoin. HQ stores only the digest of each one-time `hqa_` value. [Machine credential prefixes](access.md#machine-credential-prefixes)

| Permission | Scope | Access |
| --- | --- | --- |
| Read workspace | `read` | Read workspace status, metadata, and journal |
| Publish activity | `activity:write` | Add activity under the bound Reporter ID |
| Sync goals | `goals:write` | Synchronize goals under the bound Reporter ID |
| Pause or resume GitHub collection | `github-source:schedule` | List and inspect GitHub sources and toggle scheduling with a source revision |

The Reader preset selects Read workspace. Reporter selects Publish activity and Sync goals. GitHub Scheduler selects Pause or resume GitHub collection. An Owner can edit a preset's checkboxes or start with Custom to choose individual scopes. For example, one HQ token can read the workspace and pause or resume GitHub collection. Source-scoped local publishers, provider operations and credentials, workspace administration, and access management have separate authorization.

## Review, create, and recover

1. Choose a name, scopes, and lifetime. Selecting either reporting scope requires a stable Reporter ID. Omit it when neither scope is selected. Finite terms run 7, 30, or 90 days from issuance. Only the Reader preset permits **No expiry**. Permanent Readers count toward the active credential limit.
2. Check the workspace name and ID, owner, scopes, Reporter ID, and lifetime. The review binds the actor, initiating credential, membership revision, and inputs. If it expires or membership changes, prepare a new review. HQ limits outstanding reviews and issues at most one credential per review.
3. Confirm issuance and save the one-time value as `HQ_TOKEN` in protected storage. The confirmation includes the issued expiration. The browser masks the value, offers Reveal and Copy, and clears it on close. Keep it out of recordings, clipboard history, logs, Activity, URLs, and arguments.
4. If the response was lost, inspect the list by name and stable ID. Revoke the affected credential and issue a replacement if its value was lost. Active credentials appear first. Reuse the same Reporter ID for a replacement that should continue the same reporting history.

Revocation preserves prior goals and journal entries. It is idempotent and cannot be undone. Live report authorization is checked inside the write, so a credential revoked between initial authentication and persistence cannot write. A response lost after a committed report is recovered by retrying the exact report, not by creating another journal event.

## Personal credentials

An HQ personal access token lets a CLI or MCP client act on your behalf in explicitly granted workspaces. Each request checks the token scopes and your live role. Viewer can read. Operator and Owner can also edit metadata. Workspace administration requires a human Owner session. Provider and secret operations have their own authorization rules. [Human sign-in](access.md#human-sign-in)

| Task | Procedure |
| --- | --- |
| Issue | Sign in as a human Owner of every selected workspace. Call `personal_credential_plan` with a new `credentialId`, client label, and term of 7, 30, or 90 days, or `expiresInDays: null` for no expiry. Include the review `workspaceId` in `workspaceIds`. Check names, scopes, and lifetime, then call `personal_credential_issue` with the workspace, plan ID, and fingerprint. The review expires even for permanent tokens, which count toward the active limit. |
| Save | Capture the value once in a trusted client, place it in protected storage, and load it as `HQ_TOKEN`. Keep it out of shared MCP output, clipboard history, arguments, and logs. |
| Add grants | As the token owner and a human Owner of each new workspace, call `personal_credential_grant_plan` and `personal_credential_grant_apply`. Choose a new grant as the review workspace and supply the existing credential ID. Token and expiry stay the same. Restoring a revoked grant requires rotation. |
| Inspect or revoke | A workspace Owner can use `personal_credentials_list` or remove that workspace's grant with `personal_credential_revoke`. The token owner can revoke it everywhere with `allWorkspaces: true`. Each affected workspace records grant and revocation activity. |

## Hosted transport

Set `HQ_URL` to the HTTPS workspace origin and choose one mode per process. Load credentials through a protected environment or credential store.

| Mode | What to set | How HQ grants access |
| --- | --- | --- |
| Human sign-in | `HQ_ACCESS_TOKEN`, your short-lived Cloudflare sign-in session | HQ verifies the signed identity forwarded by Cloudflare and checks your live workspace role. |
| Unattended automation | `HQ_TOKEN`, an HQ personal access token or enrolled automation or Publisher credential. For a Cloudflare-protected workspace, also set the Cloudflare service token pair `HQ_ACCESS_CLIENT_ID` and `HQ_ACCESS_CLIENT_SECRET`. | The Cloudflare service token lets the client reach HQ without a human sign-in. The HQ credential supplies the workspace grants and scopes. |

The CLI and stdio MCP send the Cloudflare service token in `CF-Access-Client-Id` and `CF-Access-Client-Secret`, and the HQ token in `Authorization`. Configure the Cloudflare service token separately from the HQ credential. Deployments must verify the Service Auth policy and alternate ingress before relying on this flow. See [Cloudflare's service-token documentation](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/).

The client rejects mixed modes, incomplete pairs, unsafe header values, insecure remote URLs, and credential-bearing redirects. Loopback `--dev` suppresses credential variables. Sign-in pages produce guidance for the selected mode without printing proxy response bodies.

## Unattended GitHub source scheduling

A credential with the GitHub scheduling scope can list, inspect, pause, and resume GitHub evidence sources in one workspace, including sources added after issuance. It acts on behalf of the issuing Owner and requires that person to remain an Owner. The credential expires after the approved term and can be revoked in Automation settings. Repository enrollment, provider credentials, membership, and credential issuance still require their own authorization.

1. With a human Owner session, choose **GitHub Scheduler** in Automation settings, or call `automation_credential_plan` with profile `github-scheduling`, `reporterId: null`, and an expiry of 7, 30, or 90 days. You can also select this scope as part of a Custom credential. Review the workspace, scopes, and lifetime, then confirm issuance in the form or with `automation_credential_issue`. Save the one-time HQ token in protected storage.
2. In the unattended client, load the issued value as `HQ_TOKEN` and use the Cloudflare service token pair if the workspace is protected by Cloudflare. Call `github_sources_list` to find a source and its revision, or call `github_source_get` with its ID.
3. Call `github_source_set_enabled` with the workspace ID, source ID, revision, and desired `enabled` value. If the revision changed, read the settings before retrying. Disabling stops scheduling, cancels in-flight refreshes, and expires the source's evidence. Enabling makes the source eligible for scheduled collection with its saved configuration.
4. To withdraw access, revoke the credential through `automation_credential_revoke` or in Automation settings. Existing personal access tokens keep their existing permissions.

## CLI and MCP parity

Use a human Owner session for `automation_credentials_list`, `automation_credential_plan`, `automation_credential_issue`, and `automation_credential_revoke`. Inspect exact fields with `npm run cli -- schema <command>`.

For example, send the following to `automation_credential_plan` to review workspace read and GitHub scheduling together.

```json
{
  "workspaceId": "example",
  "credentialId": "release-scheduler",
  "name": "Release scheduler",
  "profile": "custom",
  "scopes": ["read", "github-source:schedule"],
  "reporterId": null,
  "expiresInDays": 30
}
```

For a preset, supply `profile` as `reader`, `reporter`, or `github-scheduling` and omit `scopes`. Set `expiresInDays` to `null` for a Reader with no expiry. Its issued and listed metadata reports `expiresAt: null`. The review still expires, and Cloudflare Access credentials have their own lifetimes. Review the returned workspace, scopes, Reporter ID, and expiry rule, then send the workspace ID, plan ID, and fingerprint to `automation_credential_issue` in the same authenticated session. Revocation takes the exact workspace and credential ID.

For deployment, apply `0039_permanent_readers.sql` for permanent automation Readers, `0048_permanent_personal_credentials.sql` for permanent personal credentials, and `0049_automation_credential_scopes.sql` for Custom and GitHub Scheduler profiles. The migrations preserve existing grants, digests, expiries, and notification triggers. Restore-test a populated export. If rollback code rejects null expiry, issue and verify finite replacements before revoking affected originals. [Release recovery](release.md#permanent-reader-recovery)

Prefer browser issuance for a human operator. CLI stdout and the MCP result expose the value once and require a trusted client. An automation credential cannot manage grants or members.

### Report goals and Activity

- **Goals.** Call `goal_sync` with the bound Reporter ID as `sourceId`. Preserve the stable `goalId`, exact `objective` including whitespace, `startedAt`, status, and source report time. Retry identical reports to recover the receipt. Older reports cannot overwrite newer ones. A changed objective needs a new goal ID. A replacement credential can continue goals when owner and Reporter ID match.
- **Status.** Use `active`, `blocked`, `paused`, `complete`, or `cleared` as reported by the source. A suspended goal is paused. Clear only the exact goal the source cleared, preserving its history. Publish a replacement with its own verbatim objective and start time. Independent progress notes leave goal status unchanged.
- **Activity.** Keep `eventId` and any `goalId` association on retries. An already-known repository ID may be attached without granting repository reads. Report transitions and periodic confirmations from the source. Dashboard polling supplies no evidence of activity. [Activity contract](activity.md)
