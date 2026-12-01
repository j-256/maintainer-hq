---
title: Troubleshooting
description: Find the next step when results are missing, access expires, or a change is interrupted.
---

# Troubleshooting

Start with the workspace, affected resource, and observation time. If a write was interrupted, keep your draft and open the saved record or operation receipt before retrying.

## GitHub refresh completed with incomplete evidence

Open **Settings > GitHub evidence > Refresh history**. Find the affected repository and read the reason beside the missing category. Access, feature availability, timeouts, rate limits, and pagination each need a different response. A finished job can still have missing results. [Interpret GitHub coverage](github.md#interpret-coverage).

## Awaiting goal sync

The reporter must check the original goal and send its current objective and status under the same identities. A browser refresh cannot confirm what the agent is doing. [Activity](activity.md).

## Live connection, stale provider evidence

Check the collection receipt or monitoring run time. The dashboard's live indicator reports its connection to HQ. GitHub and monitoring collect evidence on their own schedules. [Monitoring evidence](monitoring.md#evidence-and-freshness).

## A control is disabled

Read the explanation beside it. Check your workspace role, connection status, credential expiry, and whether the provider supports that action. For a [project transfer](project-transfers.md), check ownership in both workspaces and resolve the dependencies in the preview. [Integration availability](integrations.md).

## Sign-in expired or a save conflicted

Keep your draft open. For expired sign-in, authenticate in another tab, then return. For a revision conflict, load the changed record and compare it with your draft before saving.

## A provider operation was interrupted

Open the **same review or receipt**. The provider may have accepted a request even if the browser timed out. Follow the recovery action for its recorded outcome. Reconciliation reads provider state without repeating the write. [Hooks](hooks.md), [Monitoring](monitoring.md), and [Secrets](secrets.md).

## Something still looks wrong

Give the operator the support reference, receipt, and timestamp so they can find [corresponding logs](diagnostics.md#find-the-corresponding-logs). Keep tokens, secret values, raw provider responses, and database exports out of support messages. Sampled logs may omit an event.
