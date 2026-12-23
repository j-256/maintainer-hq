---
title: GitHub Apps
description: Grant a workspace access to selected repositories, recover registration, or change credentials.
---

# GitHub Apps

As a workspace owner connecting HQ to GitHub, start in **Settings > GitHub evidence > Authentication**. Select an accepted grant for the intended repositories and capabilities. Save the connection and inspect a new refresh or reviewed operation. If a suitable grant is missing, request access from your deployment setup operator.

For a first import, [Connect GitHub](fleet-enrollment.md#import-a-github-account) guides a permitted workspace owner through choosing an existing App with evidence collection or registering a collection-only App and accepting the exact repository list. The installation can cover all repositories. The new workspace grant allows only evidence collection on the reviewed identities, even when the App has additional permissions. Other grants keep their existing access.

## Deployment and workspace ownership

The deployment operator owns App registration and installation offers. Each workspace owner accepts only the repositories and capabilities their workspace needs. Several workspaces can use the same App with different grants. Hookrelay uses its own registration and keys for repository webhooks. [Hook setup](hooks.md)

For ongoing administration, a deployment operator can [designate a workspace owner permanently](github-app-reference.md#designate-a-github-app-administrator). Choose **Manage deployment Apps** under **Authentication** to check your access. You still need to sign in when your session expires.

Workspace owners can choose **Remove repositories** on a grant, review the selection, and apply it. Use revocation to remove the last repository. Narrowing preserves the credential reference, capabilities, and expiry, but advances the revision. Expansion requires a deployment setup permit. Disconnecting a registration affects every workspace using it. Review the cross-workspace impact first.

## Guided registration

1. As a deployment setup operator, start guided registration in **Authentication**. Choose the owning GitHub account, App name, visibility, and capability profiles. Verify actual public/private installation restrictions in GitHub.
2. Open the registration ceremony while signed in to the same HQ deployment. Approve the intended permissions on GitHub, return to HQ, and inspect the saved attempt.
3. Install the App on GitHub and select repositories. In HQ, choose the installation, repository IDs, target workspace, and capabilities. Review the offer.
4. As target workspace owner, accept the offer, select that grant in the intended connection, save, and verify its receipt. Resolve the matching access request. Pending requests expire after seven days.

## Permissions and supported behavior

| Profile | GitHub repository permissions |
| --- | --- |
| Collection | Read Metadata, Contents, Checks, Commit statuses, Pull requests, Issues, Deployments, Dependabot alerts, Code scanning alerts, and Secret scanning alerts |
| Repository maintenance | Read Metadata and write Contents and Pull requests |
| Configuration read | Read Metadata, Actions, Secrets, Variables, and Environments |
| Configuration write | Read Metadata and Actions, write Secrets, Variables, and Environments |

Each operation narrows the token to the selected repositories and permissions. GitHub calls the App manifest permission for Variables `actions_variables`. Maintenance supports dependency and Dependabot schedule PRs under ordinary repository rules. Configuration lists organization entries available to the selected repository. Scanner availability and repository access require their own verification. HQ uses no repository Administration, Workflows, or Webhooks permission.

## Protected import and recovery

For an existing App or an indeterminate manifest conversion, prepare a registration review with the exact App ID, visibility, and capabilities. Supply the matching RSA key (PKCS#1 or PKCS#8, at least 2048 bits) via the private file input. The envelope contains `version: 1`, `privateKey` as a PEM string, and optional `webhookSecret` matching GitHub's configured secret. Keep it in owner-only storage outside the checkout.

```sh
npm run cli -- schema github_app_registration_plan
npm run cli -- github-app-input --workspace <administrative-workspace> --review <review-id> --fingerprint <fingerprint> --input <private-file>
```

The CLI supports an owner-only regular non-symlink file or piped stdin. Local stdio MCP accepts a file reference. After interruption, inspect the original review. An applied receipt establishes acceptance without comparing a new file. Recover an indeterminate conversion by importing matching material or deliberately starting a new registration.

To rotate keys, create the new signing key in GitHub, review replacement under the existing registration, and submit it privately. Verify access and recovery before retiring the old key upstream. Coordinate webhook secret replacement on both sides.

## Advanced manual tokens and rollback

Choose **Advanced: manual token** to use a configured manual credential. To migrate, accept an App grant, explicitly select it in each intended connection, save, and inspect new evidence. Queued work bound to a previous revision retains its receipt. HQ does not fall back to a token when an App request fails.

To revert, inspect interrupted operations first. Select the intended manual token, save, and refresh before reviewing grant revocation or registration disconnection. Preserve journals, backup keys, and upstream installations for recovery. [Manual collector custody](github-evidence.md#source-ownership-and-credential-custody)

<span id="prepare-the-deployment"></span>
<span id="authority-lifecycle-and-interruption"></span>
<span id="verification-boundary"></span>
<span id="resource-limits-and-free-plan-compatibility"></span>

See [deployment settings and callback protection](github-app-reference.md) and [measured Paid requirements](github-app-reference.md#resource-limits-and-free-plan-compatibility) before enabling setup in production.
