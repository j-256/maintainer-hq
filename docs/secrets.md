---
title: Secrets
description: Inspect configuration, distribute a supplied secret, and reconcile managed GitHub variables.
---

# Secrets

Workspace readers can open **Secrets** in the sidebar or from a repository. Select a connection, resource, and scope. **Secrets** shows names and metadata. **Variables** shows values the provider classifies as non-secret. Filter searches the displayed page only. A failed refresh leaves previous observations visible with their timestamp.

## Provider capabilities

| Destination | Inspect | Change through HQ |
| --- | --- | --- |
| GitHub Actions repository or environment | Secret names and variable values | Supply a new secret value, review original-source removal, track desired presence, or reconcile managed non-secret variables |
| GitHub organization | Entries available to the selected repository | Inventory only |
| Cloudflare Worker | Case-sensitive `secret_text` names and `plain_text` or serialized `json` values | Supply or remove a text secret, activating a Worker deployment |

Both providers withhold stored secret values. A matching name cannot prove the value or its runtime use. Use a trusted source for values you distribute. Keep sensitive values out of variables.

<span id="browser-workflow"></span>
<span id="github-app-authentication"></span>
<span id="github-credential-boundary"></span>
<span id="encrypted-provider-credential-custody"></span>

## Set up provider access

1. For GitHub, select an accepted workspace App grant with the required read/write capability, or use a dedicated manual credential. GitHub repository permissions differ for Secrets, Variables, and Environments. [GitHub App setup](github-apps.md) and [credential permissions](secrets-reference.md#credential-storage)
2. For a manual token, an owner opens **Provider access > Add provider access**, sets the allowed resources, HQ expiry cutoff, and write permission, then reviews the settings. Supply the token through private input. Keep the cutoff within the provider token's expiry.
3. Choose **Verify read access** for one resource, scope, and entry kind. **Configured** describes credential storage. Verification tests only the selected read. **Connect resources** enrolls the approved subset for this connection.
4. To rotate or retire a credential, inspect dependent connections and confirm the review. Retirement discards HQ's usable token and disables those connections. Revoke upstream separately if needed. A restored credential requires explicitly re-enabling connections.

After interrupted credential input, open the same review and choose **Check review status**. A recorded acceptance cannot compare a replacement token. Changed access invalidates earlier prepared operations.

<span id="reviewed-private-input"></span>
<span id="durable-destination-execution"></span>
<span id="github-client-side-encryption-contract"></span>

## Distribute a supplied value

1. Choose **Distribute supplied value** or **Supply a new secret**. Select exact destinations and names. **Change scope** also captures an original source to keep until you separately confirm removal.
2. Enter the value privately. For GitHub, choose **Seal value and prepare final review**. For Cloudflare, keep the value available until execution. A mixed review uses the same value for both. Browser textarea input uses LF endings. Use private CLI file input to preserve exact UTF-8 bytes.
3. Inspect the destinations and any Worker deployment effect, then confirm. Open **Operations** for each destination's provider acceptance and subsequent metadata observation. Neither compares plaintext.
4. If interrupted, reopen the original review. Inspect any submitted destination before initiating further work. Continue pending destinations deliberately.

<span id="reviewed-retained-input-recovery"></span>
<span id="separately-reviewed-source-removal"></span>

**Recover a partial distribution.** An eligible GitHub destination can use a separately reviewed, linked recovery with its original sealed input. Review the possible overwrite. An expired payload, changed key, or Cloudflare destination requires supplying the value again. Reconciliation reads metadata and preserves uncertainty about an interrupted write.

**Remove the original source.** After confirmed destination writes and observations, prepare a separate source-removal review. Check the exact source, destinations, and current metadata before confirming deletion. Changes or uncertain writes can block cleanup. Keep a trusted copy of the value. HQ cannot retrieve a deleted secret or turn a later absent-name observation into confirmation.

## Cloudflare Workers Secrets

Configure a dedicated API token for the exact account and allowed Worker names. Cloudflare requires Workers Scripts Read for inventory and Workers Scripts Write for mutation. Verify and connect each intended Worker. No HQ repository is required. [Provider read permissions](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/secrets/methods/list/) and [write permissions](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/secrets/methods/update/)

Before confirming **Worker deployment affected**, check the serving Worker, deployment, and version. Each accepted PUT or DELETE creates and activates a deployment, even for unchanged text. HQ requires one version serving all traffic and one binding per Worker per review, including the original source. Changing two bindings on the same Worker requires independent reviews. Resolve gradual deployments or non-text binding collisions before attempting the affected change.

Supply nonempty UTF-8 text up to 5 KiB at execution. HQ retains no Cloudflare input. Deployment preflight cannot prevent another writer from racing the request. Account-level Secrets Store and cryptographic bindings are outside this workflow.

## Manage configuration without custody

Choose **Manage in HQ** beside a GitHub repository/environment entry, or create a definition under **Managed**. Readers can inspect definitions. Only owners with `secrets:write` can edit definitions or apply changes.

| Desired configuration | What HQ can confirm |
| --- | --- |
| Secret presence or absence | Whether the name exists. **Presence only** means the value cannot be compared or restored. |
| Non-secret variable value | **In sync**, **Missing**, **Drifted**, or **Unexpected** against a live read. Authorized readers can see the saved desired value. |
| Unavailable provider read | **Unavailable**. The last read cannot establish absence. |

Saving a definition changes HQ metadata. For a variable, **Review reconciliation** captures one destination and its baseline. Confirm the create, update, or delete after reviewing that baseline. If the result is indeterminate, choose **Reconcile from live state** to reread it before editing or stopping the definition. **Stop management** clears HQ's desired value while leaving the provider entry in place. Active definitions can block removal of their resource or transfer of its repository.

<span id="enrollment-and-reads"></span>
<span id="trusted-client-cloudflare-execution"></span>
<span id="resource-limits-and-free-plan-posture"></span>

For command names, private client input, key recovery, and Free-plan batch limits, see the [Secrets reference](secrets-reference.md).
