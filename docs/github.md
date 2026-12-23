---
title: GitHub evidence
description: Connect a GitHub source, check a repository's evidence, and resolve missing security checks.
---

# GitHub evidence

As a workspace reader, open **Settings > GitHub evidence > Coverage**, find the repository, and choose **Inspect**. Check which source collected each result and when it expires. **Open refresh receipt** shows what happened on the latest run. Reading Coverage or reloading the page does not collect new evidence.

To bring in a whole account, workspace owners can start at [Overview > Connect GitHub](fleet-enrollment.md#import-a-github-account). Use **Import repositories from GitHub** here to return to that workflow after accepting a grant.

## Interpret coverage

| Status | What to do |
| --- | --- |
| Coverage current | Open the repository to see CI results and security findings. Current means the supported checks were read. |
| Required checks read | Inspect any unread scanners marked **Not required** and any observed findings. |
| Access or feature gaps | Open **Inspect** for the specific unavailable checks and their GitHub settings links. |
| Evidence stale | Check the connection schedule, cooldown, and refresh receipt. Queued work has no observation time yet. |
| Provider rate limited, Read limit reached, Collection error, or Evidence incomplete | Read the receipt for the cause. Honor any provider cooldown before refreshing. |
| Awaiting evidence, Connection not configured, Collection disabled, or Not collected | Inspect enrollment, connection settings, and pending work for that repository. |

Each connection has its own evidence. A later partial refresh can coexist with an older accepted observation until that observation expires. **Last complete collection** advances when every selected repository is fully collected. Earlier repository names and source configurations retain historical receipts.

## Resolve access or feature gaps

1. In **Inspect**, follow **Security settings on GitHub**. Check that the named scanner is available and enabled. Code scanning also needs a default-branch analysis.
2. Open the collector access link for the credential your connection uses. Check repository selection and the matching Dependabot alerts, Code scanning alerts, or Secret scanning alerts read permission. A denial alone cannot identify its cause.
3. Return to HQ and select **Refresh GitHub evidence**. Inspect the new per-repository receipt to see which reads succeeded.

If your team intentionally excludes a scanner, an owner or operator can choose **Choose required scanners**, set it to **Not required**, and save the expectation. All scanners default to **Required**. HQ still attempts collection and displays findings and unread checks. Bulk expectation presets preserve these choices.

## Set up security alert access

In **Coverage**, choose **Set up alert access** for one repository or select several from the same GitHub account. Install the collection App on the selected repositories and review its read permissions on GitHub. In HQ, check the installation, review and accept its workspace grant, save the proposed connection, and refresh. A deployment setup operator prepares new grants. A workspace owner can accept the offer or reuse a matching active collection-only grant.

## Choose authentication

Select **Authentication** to request or accept a deployment-owned App grant. Owners can also select **Advanced: manual token** for a connection. Save the selected credential and verify it with a refresh. [GitHub App setup](github-apps.md)

## Manage connections

- **Connect GitHub** lets an owner name the connection, choose enrolled repositories and a credential, and set refresh and freshness intervals. **Configure later** saves a source without credentials. Use **Repositories > Review enrollment** to discover a repository first. [Fleet enrollment](fleet-enrollment.md)
- **Repositories to read** controls collection membership. Selected archived entries stay visible. Enable **Include archived repositories** to find others. A failed provider read alone does not establish deletion.
- Owners and operators can **Refresh GitHub** or cancel a run. Closing the receipt leaves collection running. Cancellation preserves completed evidence and prevents pending or in-flight results from being accepted. Viewers can inspect receipts.
- **Refresh history** opens an addressable receipt. **Refresh receipt** rereads saved progress. After interruption, reopen that receipt or reuse the original refresh ID. Activity also links to receipts. [GitHub refresh events](activity.md#github-refresh-events)

The hosted scheduler resumes queued work. Backlog and rate limits can delay a due source. For automation, credential custody, collection limits, and preview behavior, see the [GitHub evidence contract](github-evidence.md).

## Delete a connection

1. As a workspace owner, open **Settings > GitHub evidence > Connections**. Find the old connection and choose **Delete connection**. To pause collection and keep refresh history instead, use **Edit connection** and clear **Enable read-only collection**.
2. Check the workspace, connection name, repository list, and any account checks. If this is the only source for a repository, deleting it leaves a coverage gap. To keep monitoring, refresh the replacement connection and verify **Coverage** first.
3. Choose **Delete permanently** to remove the connection, its account checks, evidence, and refresh receipts. Pending work stops. Earlier activity stays visible, but its receipt links can become unavailable. Projects, repositories, tokens, App installations, and workspace grants stay in place.
4. Look for **Deleted connection** and verify the old card is gone. Saved access can still appear in **Connect GitHub**. To reconnect, create a new connection and refresh it. Deleted history cannot be restored through HQ.
