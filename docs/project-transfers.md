---
title: Project workspace transfers
description: Review who gains access and resolve dependencies before moving a project.
---

# Project workspace transfers

Open a project and choose **Move to workspace** to move its HQ metadata and repositories together. Use the preview to verify membership changes and source mappings before confirming. GitHub ownership, provider resources, credentials and previous Activity stay in their original locations.

## Review and authority

Use the same live Owner identity in both workspaces. A workspace-scoped credential cannot authorize a transfer across them. Browser owner sessions, CLI owner authentication with `HQ_ACCESS_TOKEN`, and owner-authenticated MCP share the transfer contract.

### In the dashboard

1. Select the destination and choose **Inspect destination**. Check who gains or loses access, whose role changes, and which existing destination credentials could cover the incoming records. Pending invitations grant access only after acceptance.
2. Map each local or GitHub source to a destination source of the same provider. If needed, create a disabled source with no repositories in destination Settings, return, and **Refresh preview**.
3. Resolve every blocker. Choose **Review transfer**, acknowledge the history and credential boundary, then **Confirm move**. Keep the review URL. A successful receipt links to the project in its destination.

### Automation contract

Use `project_transfer_destinations` followed by `project_transfer_preview` with the project revision and source mappings. `project_transfer_plan` takes a caller-generated UUID that can be retried with identical inputs. `project_transfer_review` reads the review or receipt. `project_transfer_apply` takes the source workspace, review ID and exact fingerprint. Access, metadata, enrollment or relevant operation changes invalidate the five-minute review. Refresh the preserved choices and review again. [Command schemas](commands.md).

## What moves and what stays

| Item | Transfer effect |
| --- | --- |
| Project and repositories | Stable IDs, metadata, expectations, lifecycle, Importance and Portfolio move together. Name conflicts, duplicate enrollment, capacity limits or an oversized graph block the whole move. |
| Observation sources | Enrollment moves to the explicitly mapped source. A source emptied by the transfer is disabled. Other enabled states, credentials and schedules are preserved. Connection-level project labels are cleared where disclosed. Destination evidence starts unverified. |
| Provider resources | Direct and repository-linked Hookrelay, Monitoring and Secrets resources block the move, including shared resources. Resolve associations at their owning surface. Stop active managed definitions first. Existing provider entries can be adopted separately. |
| Unsettled work | Open provider reviews and pending, running, partial or indeterminate operations can block either workspace. Resolve retained Secret inputs, live value reviews, receipts and cleanup. Wait for affected GitHub refreshes to finish. |

## History, receipts and live updates

Prior observations, publisher receipts, refresh history and Activity remain in the source workspace. Old URLs open read-only context and **View retained Activity** without disclosing destination details. `departed_resource_context` returns the historical name, stable IDs and move time. The destination receives current metadata and an incoming audit event. Both workspaces receive their own change notification.

If confirmation was interrupted, choose **Inspect saved result**, read `project_transfer_review`, or retry the exact Apply. A committed receipt describes the original move, even after a later transfer. Metadata, enrollments, retained context, both audit events and the receipt commit together.

## Storage, bounds and recovery

Test `0024_project_transfers.sql` on a private, isolated restore with populated history. Resolve duplicate repository IDs before migration. For an export that creates required indexes after inserts, create exported tables and indexes first, load exact data in a foreign-key-deferred transaction, then install history and notification triggers. Use a quote- and trigger-aware SQL parser. Verify foreign keys, integrity and pre/post record digests. Keep live foreign keys and history capture enabled.

Recover forward with writers that understand historical attribution. A pre-transfer restore requires quiescing writers, accounting for intervening operations and an explicit recovery decision. `TRANSFER_LIMITS` bounds a move to 100 repositories, 20 source mappings and a 256 KiB preview, with separate resource, access and review-storage ceilings. Overflow stops the transfer. Preserve committed receipts for retries. Preview and Apply make no provider calls but use database storage and writes. [Project recovery](release.md#project-recovery) and [platform limits](cloudflare-capacity.md#cloudflare-free-plan-compatibility).
