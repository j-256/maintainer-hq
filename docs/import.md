---
title: One-time metadata import and recovery
description: Review starting metadata without importing credentials or invented health.
---

# One-time metadata import and recovery

Use **Settings > Import metadata** once to populate an empty workspace. The Owner needs `read`, `workspace:admin`, and `metadata:write`. The workspace must have no projects, repositories, or prior import receipt. Use the repository editor for later changes.

## Accepted metadata

Start with the [synthetic metadata example](../fixtures/import-metadata.json). Inspect `schema metadata_import_plan` for field names and limits on bytes, projects, and repositories. The shared domain schema is `importManifest`.

- Use `formatVersion` 2 and a descriptive `sourceLabel`. Declare projects with file-local keys. For each repository, supply its full name, description, classification, lifecycle, explicit expectations, and a `projectKey` from the same file. Project keys, project names, and repository names must be unique within their scopes.
- Keep credentials, members, sources, operation state, observations, and goal identities outside the file. Unknown fields and projectless version 1 manifests fail validation. Review free text manually for secrets.
- Save the original projection and independently computed digest privately. Check how conversion maps schedules, exceptions, hook profiles, endpoint links, and baseline-dependent rules. Keep unmapped intent for separate work. A descriptive label does not authenticate origin, and missing provider evidence remains unknown.

## Exact review and retries

1. Select the file, then inspect the target workspace and records. `metadata_import_plan` normalizes order and saves an expiring review bound to the workspace, actor, initiating credential, membership revision, and exact inputs.
2. Choose **Import reviewed metadata**. `metadata_import_apply` takes the workspace, plan ID, and fingerprint. It rechecks authority, scopes, revision, expiry, and empty inventory. A single set-based transaction inserts projects and their repositories and records the receipt, plan completion, and Activity. A concurrent enrollment or failed insert leaves no partial import.
3. After a lost response, choose **Retry same import**. A successful apply returns the original receipt, even after review expiry, while the original identity, credential, membership revision, and authority remain valid. After closing the tab, inspect `metadata_import_status` for eligibility and the receipt first. The receipt survives subsequent edits. Unsaved reviews live only in the open component.

Browser, HTTP, CLI, and MCP use the same commands. Preparation saves a review. Applying it writes workspace metadata only.

## Database recovery is a different operation

Use the deployment's backup procedure for a full database restore. The backup contains identities, credential digests, queued work, and the journal. Store it privately with restricted access. Keep it out of the import UI and recover secret values separately. Never bootstrap production from a development database.

1. Export with the owning Wrangler configuration. Restore into isolated SQLite and local D1 using an explicit local database configuration and a new storage directory.
2. Check schema integrity and foreign keys. Compare normalized rows in every table against the export. For Activity and goals, compare exact text, whitespace, owners, statuses, and timestamps.
3. Test application reads and rehearse any migrations on the isolated copy. Keep the rehearsal away from live development state and remote databases.
4. Before reopening a restored deployment, reconcile revoked credentials and pending work. Old rows can revive either.

Local checks cover the export format and application schema. Use the separate [hosting rehearsal](hosting.md) for remote D1 Time Travel, Access, routes, and credentials. Switching hostnames preserves database writes. Restoring the database leaves provider tokens and ingress policy unchanged.
