---
title: Automation
description: Connect a scoped agent or script without granting owner authority.
---

# Automation

Settings > Automation creates owner-managed credentials for agents and scripts. A credential belongs to one workspace and its issuing member, can be revoked immediately, and never exceeds the issuing member's live role. Removing the issuing member revokes their credentials. Rejoining does not reactivate them. Credential values use the `hqa_` [machine credential prefix](access.md#machine-credential-prefixes), are shown once, and are stored only as digests.

| Permission | Scope | Access |
| --- | --- | --- |
| Read workspace | `read` | Read workspace status, metadata, and journal |
| Publish activity | `activity:write` | Add activity under the bound Reporter ID |
| Sync goals | `goals:write` | Synchronize goals under the bound Reporter ID |
| Pause or resume GitHub collection | `github-source:schedule` | List and inspect GitHub sources and toggle scheduling with a source revision |

The Reader preset selects Read workspace. Reporter selects Publish activity and Sync goals. GitHub Scheduler selects Pause or resume GitHub collection. An Owner can edit a preset's checkboxes or start with Custom to choose individual scopes. For example, one HQ token can read the workspace and pause or resume GitHub collection. Source-scoped local publishers, provider operations and credentials, workspace administration, and access management have separate authorization.

## Review, create, and recover

Choose a recognizable name, scope selection, and lifetime. Either reporting permission requires one stable Reporter ID. A selection without reporting permissions has no Reporter ID. The review shows the workspace name and ID, owner, exact scopes, Reporter ID when applicable, and the lifetime. Finite credentials expire 7, 30, or 90 days after issuance. The confirmation displays the issued expiration timestamp. Only the Reader preset can use **No expiry**, and a permanent Reader counts toward the active credential limit.

The server binds the review to the initiating actor, actor credential, live membership revision, and exact inputs. A changed member revision or expired review requires a fresh review even when the credential itself will have no expiry. Concurrent application cannot issue the same credential twice.

The creation response is the only opportunity to save the value. It is masked by default, with explicit Reveal and Copy controls and a close warning. The application keeps the value only in the open component, not the query cache, browser storage, ordinary journal, or credential list. Save it in protected client configuration as `HQ_TOKEN`. Never paste it into Activity, chat, command arguments, URLs, screenshots, or tracked files. Avoid screen recording during issuance. Copying deliberately places the value on the system clipboard; manage clipboard history as sensitive storage.

If the response is interrupted, inspect the credential list by its name and stable ID. Do not assume issuance failed and do not expect a repeated request to reveal the value. Revoke any credential whose value was not saved, then create a replacement. Keep the same reporter ID for the same reporting client. Changing the reporter ID creates a separate identity, not permission to alter another reporter's history. Credential history is bounded and lists active credentials first. Pending reviews expire; the server limits outstanding reviews and active credentials.

Revocation preserves prior goals and journal entries. It is idempotent and cannot be undone. Live report authorization is checked inside the write, so a credential revoked between initial authentication and persistence cannot write. A response lost after a committed report is recovered by retrying the exact report, not by creating another journal event.

## Personal credentials

An HQ personal access token lets your CLI or MCP act on your behalf in explicitly granted workspaces. A Viewer can read workspace information, while an Operator or Owner can also edit metadata such as repository classifications and project associations. HQ checks your live role and token scopes on each request. Workspace administration currently requires a [human Owner session](access.md#human-sign-in). Provider operations and secret writes follow their own authorization rules.

Sign in as a human Owner in every workspace you want to grant. Plan issuance with `personal_credential_plan`, using the review workspace as `workspaceId` and including it in `workspaceIds`. Supply a new `credentialId`, a label that identifies the client, and an expiry of 7, 30, or 90 days, or use `expiresInDays: null` for no expiry. Review the workspace names, scopes, and lifetime. The review itself still expires. A credential with no expiry counts toward the active limit and remains subject to membership checks and revocation. Call `personal_credential_issue` with the review workspace, plan ID, and fingerprint. The response contains the token once. Use a trusted CLI session and direct the value into protected storage. Keep it out of shared MCP output, shell arguments, clipboard history, and logs.

To add explicitly selected workspaces to an active token, use `personal_credential_grant_plan` and `personal_credential_grant_apply` from a human session. Select a new grant as the review workspace and use the existing credential ID. Only the credential owner can add grants, and they must be an Owner in every newly selected workspace. The token and expiration date stay the same. Rotate the credential to restore a revoked grant deliberately.

An Owner can use `personal_credentials_list` to inspect grants and `personal_credential_revoke` to remove a grant in that workspace. The token owner can revoke the whole credential with `allWorkspaces: true`. Grant and revocation activity is journaled in each affected workspace. No token values appear in lists or Activity. Use `hq schema <command>` for input fields. Set `HQ_TOKEN` to the HQ personal access token for unattended CLI or MCP use.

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

The shared operations are `automation_credentials_list`, `automation_credential_plan`, `automation_credential_issue`, and `automation_credential_revoke`. Use `npm run cli -- schema <command>` for exact bounded inputs. Use a human Owner session to review and issue a Custom credential in the browser, CLI, or MCP. For CLI and MCP, this uses the Cloudflare sign-in session where Access protects HQ. The unattended client uses the separate HQ token and, where required, the Cloudflare service token.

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

Migration `0049_automation_credential_scopes.sql` extends the stored profile values for Custom and GitHub Scheduler. It preserves existing grants, including earlier Scheduler credentials, their digests and expiry, and workspace change notifications.

Deploy `0039_permanent_readers.sql` before issuing permanent Readers. The forward migration preserves credential identities, digests, revocation state, indexes, and notification triggers while allowing null expiry for the exact Reader profile. Personal credentials with no expiry also require the later `0048_permanent_personal_credentials.sql` migration. Export and restore-test populated data before deployment. Rollback code must support the no-expiry credentials in use. If rolling back to a version that rejects them, issue and verify finite replacements for affected Readers or personal credentials before revoking the originals. Do not restore an older database to undo this feature.

Issuance returns a privileged one-time value on CLI stdout or in the MCP tool result. Use an owner session only in a trusted client that protects those outputs. Prefer the browser flow for human issuance. Workspace automation credentials have no scope to list credentials, prepare or issue grants, or manage members. All surfaces call the same application service.

Reporters call `goal_sync` with their bound reporter ID as `sourceId`. Retain the actual goal's stable `goalId`, exact `objective`, `startedAt`, status, and source report time. Preserve whitespace. Retrying the same report returns its original receipt; an older report cannot overwrite a newer one. A changed objective requires a new goal identity. Human-owned and reporter-owned records are distinct even when the same workspace member issued the credential. Replacement credentials with the same owner and reporter ID can continue that reporter's goals.

Statuses are `active`, `blocked`, `paused`, `complete`, and `cleared`. Report `paused` when the source suspends the goal, not `blocked` or `active`. Report `cleared` only after the source clears that exact goal; it preserves history without claiming completion. Publish the new goal separately, retaining its own verbatim objective and start time. Source status and substantive work updates are separate evidence; reporting an unrelated progress note does not refresh or resume a goal. HQ does not control the source goal scheduler.

For Activity, retain `eventId` across retries and change it only for a distinct update. Pass the existing `goalId` to group a report with one of the same owner's and bound reporter's goals; preserve the association on retries. A Reporter can also attach a report to an already-known repository ID without gaining access to repository data. It cannot rewrite another actor's or reporter's update. Reported work is not independently observed provider evidence. Report transitions and periodic confirmations; polling the dashboard alone must never make an inactive source appear alive. See the [Activity contract](activity.md) for pagination and historical grouping.
