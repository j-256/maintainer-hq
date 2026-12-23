---
title: Monitoring workspace
description: Connect Endpoint Monitor, link a target to a repository, verify scheduled checks, and diagnose incidents.
---

# Monitoring workspace

Open **Monitoring** to see scheduled checks and incidents. Workspace owners can connect Endpoint Monitor. If a connection already exists, [choose a target](#add-or-link-a-target) or [check the latest evidence](#evidence-and-freshness).

## Connect Endpoint Monitor

1. Choose **Connect Endpoint Monitor**. HQ selects the only available provider or asks you to choose one. You can edit the suggested connection name.
2. Choose **Check access**. Review the target count, permissions, and schedule settings. This reads provider metadata without sending a probe or saving anything.
3. Choose **Save connection** to see existing targets. **Access verified** means HQ could read the provider. Check the scheduled evidence separately. Connecting does not enable the scheduler or link repositories.

| If you see | What to do |
| --- | --- |
| **No approved provider** or **Private binding unavailable** | Use **Copy request** to ask the deployment owner to [configure access](hooks-monitoring-reference.md#deploy-monitoring-support). Keep credentials out of messages. Choose **Check again** after setup. |
| **Endpoint Monitor access needs attention** | A deployment owner must check the credential, workspace scope, expiry, and read permission. Use **Retry provider summary** after repair. If the approved provider changed, a workspace owner can use **Review connection**, select the replacement, and check access before saving. |
| **Disabled in HQ** | A workspace owner can enable reads in **Connection settings**. Disabling the connection leaves provider checks and notifications running. |
| Scheduled checks are disabled or missing | Ask the deployment owner to enable scheduling in Endpoint Monitor. Manual probes cannot establish scheduled coverage. |

## Add or link a target

1. Select a target name to reuse a check. To create one, an operator with provider configuration access can choose **Add first target** or **Add target**.
2. For a new target, enter a public **Endpoint URL** without credentials and review the suggested permanent **Target ID**. Enter an expected status such as `200` for a health endpoint. Leaving it blank accepts responses below 500, including 404. Expand **Request settings and response checks** to adjust thresholds or check the response body.
3. Choose **Review changes**, verify the ID, URL, and conditions, then **Confirm change**. After acceptance choose **View target**. A provider conflict leaves the draft available for review.
4. If you can edit workspace metadata, choose **Link repository** on an unlinked target or **More > Related repositories** to edit existing links. Verify the selection and choose **Save links**. One target can serve multiple repositories.
5. Wait for a matching scheduled check and a fresh scheduler run. Check the [repository overview](repositories.md#read-the-repository-overview) for coverage.

## Find checks that need attention

Choose the Endpoint Monitor connection and select **Needs attention** under **Target evidence**. Select a target name for its last scheduled check, configuration, and incidents. Search accepts a target ID, URL, or linked repository. If **More targets remain** appears, choose **Next** even if the page has no matches.

## Evidence and freshness

| What to check | What it tells you |
| --- | --- |
| **Schedule and evidence details** | The last completed scheduled run, whether probing was enabled, and any errors or notification failures. A run becomes overdue three minutes after its scheduled time. |
| Target's last check | A pass or failure applies to the saved configuration revision and target. Its deadline is the earlier of start or scheduled time, plus the checked interval and two minutes of grace. An edit needs a new matching check, even after restoring old settings. |
| Incident | A recovery check can pass while an incident remains unresolved. Healthy checks can age out of the bounded history. |
| Repository coverage | Explicitly linked targets need a matching passing check and a fresh, enabled scheduler run using the saved configuration. An unresolved incident still warns. [Repository overview](repositories.md#read-the-repository-overview) |

Read timestamps, target configuration, and absence of incidents cannot establish that a probe succeeded. An overdue scheduler indicator does not send an independent missed-run alert.

## Manual diagnostics

Choose **Probe now** to run the target's saved request. You need operator access, an enabled connection, and the provider's `probe` capability. Inspect pass/fail, HTTP status, elapsed time, and completion time. A diagnostic leaves scheduled evidence, thresholds, incidents, and notifications untouched.

If interrupted, choose **Recover result** in the same tab. A CLI or MCP client can reuse the original request ID and exact inputs. If the result stays indeterminate, **Probe again** makes a new request. A connection allows one diagnostic at a time and enforces a short cooldown.

## Configuration and triage

- Use **Edit** to update an existing target. **More > Schedule and defaults** changes shared settings.
- Review the change and expiry, then confirm. A conflict preserves the draft. Load the latest saved configuration before reviewing a revised change. After acceptance, check for the next matching scheduled run and target result.
- To meet a repository expectation, use its Monitoring action to edit or create a target, then **Link monitor** and check coverage. A target can serve several repositories. [Resolve an expectation](repositories.md#resolve-an-expectation)
- Open the incident to review an acknowledgement, snooze with an exact end time, or dismissal. Triage changes operator state and leaves probe evidence intact.

## Operations and recovery

Open the addressable review or **Operations** after a lost response. Only the original actor and credential can confirm. An authorized operator can reconcile the original provider receipt, including after connection disablement. Keep the original credential reference available. If the receipt has expired or cannot be recovered, preserve the uncertainty and inspect provider state before taking another action.

<span id="shared-command-contract"></span>
<span id="provider-deployment-and-credential-boundary"></span>
<span id="resource-and-free-plan-considerations"></span>

For CLI/MCP commands, private bindings, scheduler retention, and Free-plan estimates, see the [Monitoring reference](hooks-monitoring-reference.md#monitoring).
