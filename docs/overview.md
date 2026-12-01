---
title: Read the fleet overview
description: Find observed problems, overdue reviews and missing evidence.
---

# Read the fleet overview

Open **Overview** from the HQ logo. Choose **Problems**, **Reviews**, or **Coverage gaps**, then search by project, repository, connection, or reason. Open a result for its evidence or next action. The URL keeps your filters.

## Read status with its evidence

| Category | What to look for |
| --- | --- |
| Problems | Failed default-branch CI, security findings, a visibility mismatch, exhausted hook deliveries, unresolved signals, open incidents, or fresh check failures against the saved configuration. Open the check or provider record. Optional expectations still surface observed failures. |
| Reviews | A repository expectation or project Portfolio decision passed its review date. A project appears once, even without repositories. |
| Coverage gaps | A required outcome is missing, collection is disabled, a provider read failed or was limited, or evidence is stale or future-dated. **Last known** dates an earlier observation. Check this category even when Problems is empty. |

Counts include the active workspace's repository evidence and selected operational previews before search. Problems sort first, then reviews and coverage. Severity and project Importance influence ordering. Importance expresses a maintainer's priority.

## Follow the relevant resource

Open a repository's **Operational checks** to see the linked hooks and monitors behind its assessment. A resource needs an explicit association. A healthy monitoring assessment requires fresh evidence matching the target configuration. [Resolve a repository expectation](repositories.md#resolve-an-expectation).

**Operational previews** shows up to two Hooks or Monitoring connections at a time. Page through connections to change which contribute to the counts. Hooks uses a signal/delivery sample and the first exhausted-delivery page. Repeated signal codes are grouped. Monitoring uses the scheduler snapshot and the first pages of targets and open incidents. Open the provider workspace for further pages.

## Refresh and live updates

**Refresh operations** rereads the displayed connections. Preview times age locally after a minute. A read failure offers a retry. To collect new GitHub evidence or run a monitoring probe, open its source or target and inspect the resulting receipt. The live indicator tracks HQ's connection to your browser. [Live updates](push.md) and [troubleshooting](troubleshooting.md).

## CLI and MCP

Use `workspace_attention` for filtered, paginated repository evidence and reviews. It excludes operational previews. Use `attention_connection` with a connection ID and revision for that connection's attention items. Both require workspace read authority. [Command schemas](commands.md).
