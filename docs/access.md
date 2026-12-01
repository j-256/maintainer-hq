---
title: Identity and workspace access
description: Invite a teammate, choose a role, check permissions, or recover access.
---

# Identity and workspace access

Sign in to the dashboard with the account your workspace owner invited. If your workspace is missing, check which account you're using and ask the owner to confirm the invitation address and expiry.

## Give someone access

1. As an Owner, open **Settings > Members**.
2. Enter the email address the person uses to sign in, choose a role, and set an expiry.
3. Tell the person to open the dashboard and accept the invitation using that account. HQ does not send invitation emails.

| Role | Choose it when the person needs to... |
| --- | --- |
| Viewer | Inspect workspace data and set personal display preferences. |
| Operator | Also edit metadata and perform permitted provider operations. |
| Owner | Also manage membership, credentials, and connections. |

## Member controls

Use **Settings > Members** to change a role, revoke an invitation, or remove a member. Keep at least one Owner. Removing a member revokes their machine credentials and pending invitations. Inviting them back requires fresh credentials. An invitation can be accepted only while the inviter retains the necessary authority.

If an invitation request times out, retry with the same `invitationId` and fields. If a role change or removal conflicts with another edit, reload the member and review their saved role before trying again.

## Repository and provider permissions

Open a repository and choose **Access & operations** beside **Edit expectations**. Read the row for the action you need. If permissions just changed, choose **Check access again**.

| What you see | What to check |
| --- | --- |
| Role or scope required | Your workspace role and the scopes of the credential used by this client. Both must allow the action. |
| Credential configured | HQ can resolve the credential. Check the source's GitHub coverage for the actual read result. |
| Open GitHub webhook settings | The repository has an enrolled GitHub source. GitHub checks your own browser sign-in when you open the link. |

**Maintained** and **Watchlist** are tracking choices. Provider operations require their own permissions. For webhook installation, follow [Resolve hook expectations](hooks.md#resolve-hook-expectations). GitHub's standard Admin role or a custom role with **Manage webhooks** can manage repository hooks. Fine-grained credentials need **Webhooks: write** to create one. [GitHub roles](https://docs.github.com/en/organizations/managing-user-access-to-your-organizations-repositories/managing-repository-roles/repository-roles-for-an-organization), [custom role permissions](https://docs.github.com/en/enterprise-cloud@latest/organizations/managing-user-access-to-your-organizations-repositories/managing-repository-roles/about-custom-repository-roles), and [webhook API permissions](https://docs.github.com/en/rest/repos/webhooks#create-a-repository-webhook).

## Sign out or switch accounts

Save open changes. Choose **Sign out** under your account in the sidebar (**Menu** on mobile), check the account, then choose **Sign out of Access**. This revokes that identity's sessions across applications protected by the same Cloudflare Access team. Return to the dashboard to sign in again. [Cloudflare logout behavior](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/#log-out-as-a-user).

## First-owner setup

For an empty installation, the deployment operator must issue a short-lived permit for the intended verified account. Follow [first-owner setup](access-reference.md#first-owner-setup) before inviting other members.

## Lost access and recovery

If another Owner can sign in, have them verify the replacement account, invite it, and remove the obsolete membership. If no Owner can sign in, the deployment operator must follow [lost-owner recovery](access-reference.md#lost-access-and-recovery).

<span id="machine-credential-prefixes"></span>
<span id="human-sign-in"></span>

## Shared commands and transport

See the [membership commands](access-reference.md#shared-commands-and-transport), [human CLI sign-in](access-reference.md#human-sign-in), and [machine credential prefixes](access-reference.md#machine-credential-prefixes).
