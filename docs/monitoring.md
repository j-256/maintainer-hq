---
title: Monitoring workspace
description: Check a target, diagnose an incident, and review a change to the monitoring schedule.
---

# Monitoring workspace

Workspace readers can open **Monitoring**, choose the Endpoint Monitor connection, and select **Needs attention** under **Target evidence**. Select a target name for its last scheduled check, configuration, and incidents. Search accepts a target ID, URL, or linked repository. If **More targets remain** appears, choose **Next** even if the page has no matches.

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

- **Edit** changes the target URL, HTTP method, accepted statuses, timeout, thresholds, or response assertions. **Add target** creates a check for a public HTTP/HTTPS URL. **More > Schedule and defaults** changes shared settings.
- Review the change and expiry, then confirm. A conflict preserves the draft. Load the latest saved configuration before reviewing a revised change. After acceptance, check for the next matching scheduled run and target result.
- To meet a repository expectation, use its Monitoring action to edit or create a target, then **Link monitor** and check coverage. A target can serve several repositories. [Resolve an expectation](repositories.md#resolve-an-expectation)
- Open the incident to review an acknowledgement, snooze with an exact end time, or dismissal. Triage changes operator state and leaves probe evidence intact.

## Operations and recovery

Open the addressable review or **Operations** after a lost response. Only the original actor and credential can confirm. An authorized operator can reconcile the original provider receipt, including after connection disablement. Keep the original credential reference available. If the receipt has expired or cannot be recovered, preserve the uncertainty and inspect provider state before taking another action.

<span id="shared-command-contract"></span>
<span id="provider-deployment-and-credential-boundary"></span>
<span id="resource-and-free-plan-considerations"></span>

For CLI/MCP commands, private bindings, scheduler retention, and Free-plan estimates, see the [Monitoring reference](hooks-monitoring-reference.md#monitoring).
