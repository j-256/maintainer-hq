---
title: Hooks workspace
description: Install a repository webhook, edit notification routing, and recover failed deliveries.
---

# Hooks workspace

Open **Hooks** and select the Hookrelay connection. Viewers can inspect delivery and subscription metadata. Owners enroll connections. Operators with the relevant provider grants can review routing changes and retry exhausted deliveries.

## Check repository coverage

Open **Hooks > Coverage** and choose **Scan repositories**. Viewers can inspect the selected connection. The health sample above the results counts deliveries. Coverage compares GitHub installation, Hookrelay routing, and HQ repository links. Scanning sends no pings and does not change routing or expectations.

1. Check the scope. The scan includes enrolled repositories across projects, even archived repositories and those with unmanaged expectations. Owners can choose **Discover repositories on GitHub** to [review enrollment](fleet-enrollment.md#review-individual-pages) for missing repositories, then scan again.
2. Watch the progress bar. The total comes from the enrolled list at the start of each scan. Every result advances the count, including repositories that could not be checked. Filtering changes only the visible results. If the scan stops early, review the partial results and choose **Scan again** when ready.
3. **Outside scope** lists repositories the selected connection excludes. **Repo unavailable** lists names GitHub could not resolve for the installed App. Expand a row to check for a rename, transfer, or access change. **Unverified** lists unexpected access failures and incomplete reads. For an unexplained denial, check the App installation and webhook permissions. Coverage stays unknown in all three groups.
4. Choose **Missing hooks** to find repositories without hooks and routes without GitHub webhooks. A repository with only some profiles can count as covered. Turn on **Flag missing Activity, Stars, or Alerts** to include those gaps without changing expectations. Expand a repository to see each subscription alongside its GitHub hook and routing actions. Filters can overlap when an incomplete scan finds an orphan.
5. Choose the action for the finding. Review each repository and destination before sending private activity or security alerts. Only editors with operation access and provider permission can install profiles.

| Finding | Action |
| --- | --- |
| No hooks or a missing profile | Choose **Add Activity**, **Add Stars**, or **Add Alerts**. Select destinations, choose **Review installation**, and inspect the events and repository ID. Choose **Back to coverage** to revise the selection or **Apply setup** to install. Check installation and delivery separately. |
| Missing GitHub hook | Use **Reinstall** with the original destinations for eligible automatic routes. Legacy or manually held receivers need their original provider workflow. |
| Missing HQ link or disabled routing | Use **Link repository** or **Edit routing**. Inspect shared effects before saving. |
| Orphaned hook | Match the hook ID in **GitHub webhook settings**. Hookrelay found no canonical route, alias, or retired route for this receiver. Check ownership before removal. HQ cannot delete an unowned webhook. |
| Retired, duplicate, invalid, or mismatched receiver | Inspect the hook ID, route, and event set before using **Manage subscription** for an owned hook. Archived repositories are inspection-only for profile installation. |

After each change, check the receipt and scan again before reviewing the next profile. Follow [setup recovery](#install-a-github-hook) after an interruption. [CLI and MCP audit reference](hooks-monitoring-reference.md#audit-and-repair-repository-hooks)

## Install a GitHub hook

1. Choose **New GitHub hook** and select an enrolled repository. Inspect its live webhook IDs, active states, and subscribed events. Continue through pages if the inventory is incomplete.
2. Choose a subscription name, existing destinations, and events. **Review setup** shows the exact routing and GitHub changes. **Apply setup** creates provider routing, links the repository, assigns its project if needed, and installs the signed hook.
3. Choose **Check verification**. The receipt distinguishes routing, repository link, GitHub installation, and observed delivery. A setup ping verifies a different event from delivery to a destination.

Automatic setup needs active provider configuration, the `provision` grant, GitHub authority, setup key, and ingress origin. When a trusted third party will install the webhook, choose **More > Manual handoff**. [Private handoff instructions](github-handoff.md)

After an interruption, reopen the saved setup review in **Operations** and choose **Reconcile setup**. If installation was rejected or never submitted, **Review installation again** reuses the saved subscription. If installation remains uncertain, investigate the original receipt. A missing HQ link can be added separately after successful installation.

## Browsing and freshness

- Choose **Needs attention** to inspect all retained exhausted deliveries, including those outside the recent health sample. The attention view clears any subscription filter.
- Inspect a delivery's event, destination, and state. **Recorded without notification** means the adapter stored an event without requesting delivery.
- Select **Next** when a filtered page has a continuation, even after a page with no matches. **Refresh** restarts at the newest state. Recent signals and retention timestamps describe bounded observations.

## Subscription routing

In **Subscriptions > Edit routing**, enable or disable the subscription, choose destinations, and set optional event-type and severity filters. Use exact lowercase event types, prefixes ending in `.*`, or `*`. Separate entries with commas. Empty fields add no restriction, exclusions win, and destination filters further narrow subscription filters.

Choose **Review changes**, inspect the before/after policy and affected repositories, then **Apply routing**. Disabling routing or removing its destinations affects future notifications. Queued deliveries, upstream hooks, and retained events have separate lifecycles. After an interrupted apply, use **Reconcile with Hookrelay** from the original operation.

**Refresh routing** fetches the latest settings from Hookrelay. Once you edit the form, the button changes to **Discard changes**. Choose **Keep editing** to return to your draft or **Discard and reload** to replace it and stay in the editor. If the refresh fails, HQ keeps your edits. **Close** exits the editor and asks before discarding unsaved changes.

## Resolve hook expectations

From a repository or bulk **Edit expectations** draft, use the action beside **Hook coverage**. Choose **Link subscription** for an existing route, **Configure routing** to enable it or add destinations, or **Create subscription** for a new installation. Each enrolled subscription needs one primary project and may link to several repositories. Changing shared routing affects other linked repositories.

Choose **Check coverage** to verify that an explicitly linked subscription is enabled and has a destination. **Check installation and delivery** reads upstream and retained-event evidence separately. Return with **Back to expectations** and save your HQ rules. [Repository expectations](repositories.md#resolve-an-expectation)

## Deliberate retries and recovery

Open an exhausted delivery and choose **Review retry**. Confirm the event, sink, generation, time, and expiry. Hookrelay uses the sink settings in force at execution. A retry can duplicate a message. Queue acceptance leaves final delivery to the provider.

If interrupted, choose **Reconcile with Hookrelay** on the original receipt. An authorized operator can reconcile a retry even after connection disablement. Retain its original provider credential reference. A missing receipt leaves the outcome uncertain. Pending deliveries continue through the provider's queue.

## Operational dispositions

To acknowledge a signal or exhausted delivery, review its exact records, choose `recovered`, `obsolete`, or `accepted-loss`, enter a safe note, then confirm. This needs the provider's `resolve` grant. An acknowledged delivery stays failed in history. Reopen its receipt to reconcile an uncertain result.

## Destination, subscription, and owned-hook lifecycle

- **More > Manage destinations** creates Discord, ntfy, or webhook destinations. Review metadata before entering private configuration in the dedicated form. Owners and operators need the provider's provisioning and custody grants for private setup.
- To retire a destination, unlink it from enabled subscriptions first. Its pending deliveries and recovery material remain available. Restoration requires its own review.
- **Manage subscription** can retire or restore the subscription. Restore leaves it disabled until a routing review enables it. Upstream deletion is a separate action.
- To adopt an existing GitHub hook, match the observed numeric repository identity and exact HTTPS receiver. Use an authenticated ping to verify signing. Review event or active-state edits and upstream deletion individually.
- If private input or Apply is interrupted, open **Operations > Reconcile saved receipt**. Keep the original provider credential available.

<span id="shared-command-contract"></span>
<span id="cli-and-mcp"></span>
<span id="provider-deployment-boundary"></span>
<span id="additional-client-credentials"></span>
<span id="activation-and-recovery"></span>
<span id="resource-and-free-plan-considerations"></span>

For commands, protected destination input, provider deployment, and Free-plan limits, see the [Hookrelay reference](hooks-monitoring-reference.md#hookrelay).
