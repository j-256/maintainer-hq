---
title: Review fleet enrollment
description: Enroll GitHub repositories or reconcile renamed, transferred and archived records.
---

# Review fleet enrollment

As a workspace Owner, open **Review enrollment** from **Overview** or **Repositories**. You can add HQ records, update verified names and archive state, or change collection membership. These actions leave GitHub repositories and permissions alone.

## Choose what to check

Select an enabled, configured GitHub source, choose a scope and press **Check GitHub**.

| Scope | What it checks |
| --- | --- |
| Changes to HQ repositories | Enrolled workspace records, including repositories outside scheduled collection. |
| Owner or organization catalog | Repositories visible to the source credential for the exact GitHub owner you enter. |

Page through the results and check observation time and coverage. Closing the dialog on Overview leaves a dated summary of the last checked page until you leave the view. Use **Review enrollment** again to check and select rows. Missing, forbidden or incomplete reads cannot establish deletion or archive state. A provider cooldown shows when to retry.

## Select and review

1. Select verified rows across pages, then **Configure repositories**. Conflicting identities need manual resolution. For each new repository, choose the owning project and tracking classification. New records require CI and security by default. Hooks and monitoring start unmanaged.
2. Select collection membership separately. New repositories stay outside collection unless selected. To remove the last member, disable the source and edit its scope under **Settings > GitHub evidence**.
3. Choose **Prepare review** to verify selected identities again. Inspect exact names, archive state and collection changes, then **Apply reviewed changes**. The batch saves together. A membership change or collected rename invalidates the source's old queued work. Removed members keep their historical observations. Archiving alone leaves collection enabled.

## Identity and stale reviews

HQ uses GitHub node identity to follow verified renames and transfers. A first lookup records the identity observed then. A reused name, contradictory identity or duplicate record needs a decision. Reviews expire from the oldest verification. If source, repository, project, identity or access changes, return to choices, adopt the updated versions, and prepare again. Replace or remove missing selections.

## Recover an interrupted request

Keep the `fleetReview` URL with the same workspace, identity and credential. The original tab retains validated inputs for an interrupted preparation. After an uncertain Apply, use **Check saved review**, then retry only the same review and fingerprint if necessary. A missing receipt may mean the request is still running. Repeating a committed Apply returns its original receipt.

## Shared commands and bounds

Use `fleet_sources`, `fleet_discover`, `fleet_reconciliation_plan`, `fleet_reconciliation_review` and `fleet_reconciliation_apply`. Discovery needs live workspace read and admin authority. Applying also needs metadata-write authority. [Command schemas](commands.md).

Each provider page and review covers up to 25 repositories. Discovery uses one fixed GraphQL query and verification up to two within 25 seconds. Each source retains one five-minute cache with its original observation time. Cursors bind to the source revision and scope. Cache changes share the credential budget and provider cooldown with Work and Releases. Saved review size, pending reviews and cleanup are bounded. [Resource costs](cloudflare-capacity.md#cloudflare-free-plan-compatibility).

Before deploying the migration, test a private restore that preserves identity bindings, receipt history and workspace-move cleanup. [Fleet discovery recovery](release.md#fleet-discovery-recovery).
