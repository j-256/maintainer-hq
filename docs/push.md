---
title: Live workspace updates
description: Check whether the dashboard is receiving changes and recover a stale view.
---

# Live workspace updates

Open **Connection details** in the dashboard header when a change seems late. Compare the last transport response with the last accepted data for this view. Use **Check current view** for a fresh HQ read. To verify a provider result, open the resource and its collection or operation receipt.

## Connection details

| What you see | What to do |
| --- | --- |
| Live | Changes arrive automatically. If a read failed, **Check current view** retries active reads while keeping drafts, filters, fixed Activity pages and the selected receipt. |
| Renewing live updates | Wait for automatic renewal. Each connection has an authorization deadline and an update budget. |
| Reconnecting or fallback | Check the retry time. HQ reconnects with backoff and checks for changes once a minute while the tab is visible and online. Use **Check current view** if you need the data sooner. |
| Offline or paused | Reconnect to the network or return to the tab. The socket and fallback reads resume with a catch-up from the saved cursor. |
| Provider evidence looks old | Check its observation time and refresh the source if needed. A fresh HQ read preserves the evidence's original time. |

Recent events distinguish timeouts, rejected messages, changed access and service failures. A close code alone may leave the cause unknown. Event timestamps and close codes stay in tab memory until reload, view change or membership renewal. [Operator diagnostics](diagnostics.md).

## Protocol and authorization

The browser loads `workspace_view`, then opens one same-origin WebSocket at `GET /api/events`. It supplies the workspace, view, cursor, membership revision and, for repository detail, repository ID. The Worker verifies the exact Origin, principal and live workspace read authority. Publishers and Reporters cannot subscribe. The Worker supplies the trusted identity to the workspace's SQLite-backed `WorkspaceEvents` Durable Object through `WORKSPACE_EVENTS`.

Version 2 `ready` and `update` frames identify the workspace, view and notification revision. A delta carries its start and end cursors, allowed records and deletion keys. A reset requests a new baseline. The ready frame includes authorization expiry. Each view keeps its newest accepted records when frames repeat or HTTP responses arrive out of order. Version 1 and `workspace_snapshot` remain available to older clients.

| Change | Which read follows |
| --- | --- |
| Repository overview | Activity, associations and identity changes refresh their own data. An operational update reads saved coverage and lease progress via `repository_coverage_get`. Superseded results remain last known. The initial check or **Check linked resources** starts a provider read. |
| GitHub coverage or an open receipt | Recheck visible repositories, or the selected run and its history. During bursts, push-triggered coverage, history, receipt and source-credential reads wait at least five seconds between reads. Switching to Connections keeps filters and stops the coverage read. |
| Fleet Overview | Changes to hooks, monitoring, associations, operations or access recheck up to two selected operational connections. Unrelated Activity and GitHub progress leave these previews alone. |
| Other open views | Grouped Activity, provider snapshots and operation history reread relevant mounted queries. Repeated notifications coalesce, including one final check for changes during a read. Hidden tabs catch up on return. Access changes apply across views. Invitations refresh separately for potential nonmembers. |

`VIEW_COLLECTIONS` and `VIEW_TOPICS` in `shared/workspace-sync.ts` define each projection. `shared/workspace-push.ts` and `src/lib/workspace-query-refresh.ts` define transport and refresh limits. Explicit refresh also rechecks derived state, including credential availability. Display clocks age evidence locally.

The server checks membership and credential authority before reading and again before sending. Attachments retain identity, revisions, authorization deadline, view and delivered cursor through hibernation. Each socket expires at the earlier of credential expiry, Access expiry or 30 minutes. Alarms enforce expiry. Limits are 32 sockets per workspace, eight per subject and 256 notification frames per connection. Equivalent subscribers can share a computed delta.

Automatic heartbeats need no interval timer or D1 read. Client operations use reviewed HTTP commands. On admission, HQ releases expired slots and sockets silent for 90 seconds since the last heartbeat or admission. Older attachments without a recorded start retain their authorization deadline. A responsive idle tab can remain connected. [Automatic-response timestamps](https://developers.cloudflare.com/durable-objects/api/state/#getwebsocketautoresponsetimestamp).

## Durable delivery and recovery

Browser, CLI, MCP, local reports and scheduled collection use the same D1 change journal. A record change commits with its workspace revision, pending topics and changed keys. Keys track updates and deletions without copying record bodies. Activity and receipts retain the audit history. One [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) reads the cursor, retention floor, keys and projected records. Derived source reads retry across concurrent changes.

| Event | Recovery |
| --- | --- |
| Journal gap, changed membership revision or too many changes | Reload the affected view. The journal keeps a 4,096-sequence window with collection-specific floors. A catch-up supports 128 keys and 256 KiB. Overflow returns a reset before advancing past unseen records. A failed load keeps the prior content and shows its error. |
| Invalid frame, wrong scope or slow observer | Reconnect and catch up through authorized reads. Revocation closes the socket, clears affected caches and refreshes the session. |
| Delivery interrupted after a write | HQ clears pending topics only after acknowledging the matching revision. The minute scheduler retries up to ten workspaces. Later writes can retry directly, and reconnects catch up by reading. Check `hq.push.interrupted` and scheduled invocations. Without Cron, idle repair depends on a later write or reconnect. |
| Migration | Export D1 privately and test a restore. Install trigger-compatible write-count checks before `0014_workspace_push.sql` because D1 includes trigger effects in `meta.changes`. Apply `0020_workspace_sync.sql` before view-sync code. Deploy the reviewed `workspacePush: true` artifact with its Durable Object migration. |
| Rollback or restore | Preserve both schemas, compatible writers, newer data, Secrets retention, Durable Object class, binding, namespace and migration history. Prefer forward recovery. After a database restore, reload clients for new baselines. Verify the Worker, D1, Access policies, domain, bindings and schedule. |

## Cloudflare Free-plan compatibility

SQLite-backed Durable Objects support hibernating sockets on Free and Paid. Free includes 100,000 requests and 13,000 GB-s per day. Paid includes one million requests and 400,000 GB-s per month. Connections, RPC and alarms consume requests. Incoming WebSocket messages are billed at a 20-to-1 ratio, outgoing messages are free, and hibernation avoids idle duration charges. Verified 2026-12-01. [Pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/).

Changes and observers add D1 writes, projection and authority reads, acknowledgements, alarms and storage work. An idle scheduler tick adds one outbox query and no GitHub calls. The scheduled collector already exceeds Free's D1 and CPU limits. Its Paid statement fixture includes dispatch. Deployed delta CPU, fleet row usage and observer fanout still need measurement. [Collector measurements and limits](cloudflare-capacity.md#cloudflare-free-plan-compatibility).
