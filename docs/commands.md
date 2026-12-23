---
title: Commands and MCP
description: Find the shared command contract and choose safe browser, CLI, or MCP authentication.
---

# Commands and MCP

Use `list` to find a command, `schema` to inspect its inputs, and `call` to run it. The browser, CLI, HTTP API, and MCP enforce the same workspace permissions, revisions, validation, and review rules.

## Discover exact inputs

With the locked dependencies installed, run these commands from the checkout.

```bash
npm run cli -- list
npm run cli -- schema project_get
npm run cli -- schema activity_add
```

Discovery works offline. The schema gives exact names, required fields, bounds, and allowed values.

## Call one command

Create `request.json` with the real `workspaceId` and `projectId` from your authorized workspace. Set `HQ_URL` to the HTTPS workspace origin and select one credential mode in protected configuration. For human sign-in, use `HQ_ACCESS_TOKEN`. For unattended use, load `HQ_TOKEN` and, at a Cloudflare-protected origin, the `HQ_ACCESS_CLIENT_ID` and `HQ_ACCESS_CLIENT_SECRET` pair. [Hosted transport](automation.md#hosted-transport)

```bash
npm run cli -- call project_get --input request.json
```

Use `--input -` to read command metadata from stdin. Secret values are not ordinary command inputs. [Secrets](secrets.md) documents its dedicated private-input boundary.

## MCP transports

Use `/mcp` on your protected application origin for hosted MCP. For stdio, run the executable directly from the checkout to keep package-manager output out of the protocol stream.

```bash
npx tsx cli/mcp.ts
```

For isolated development, use an explicit loopback URL with `--dev` to suppress credential variables.

```bash
npx tsx cli/mcp.ts --url http://127.0.0.1:5178 --dev
```

Tool discovery exposes the shared bounded commands and their input schemas. A tool's presence is not permission to execute it. Reader, Reporter, and publisher credentials remain intentionally narrow. Hosted MCP cannot read your local files or environment; the trusted local Secrets input helper has a separately constrained interface.

## Retries and reviews

After an interrupted submission, inspect its receipt or saved revision. Retry with the original ID and identical inputs. A changed input requires a new operation. Consequential actions bind the actor, authority, revisions, fingerprint, and expiry to the reviewed inputs.

## GitHub App operations

The `github_apps_list`, `github_app_registration_*`, `github_app_manifest_*`, `github_app_installations_list`, `github_app_repositories_list`, `github_app_connection_*` and `github_app_grant_*` command families expose bounded metadata through the shared API, CLI and MCP. Use schema discovery for the exact command and inputs. Deployment setup requires a verified human setup permit plus live administrative workspace ownership; a workspace owner accepts its own offered grant independently. Automation credentials cannot become deployment setup operators.

Private signing material uses the dedicated browser file input, CLI `github-app-input` command or local stdio MCP private-file adapter. It never belongs in an ordinary command or MCP argument. See [registration, protected import and recovery](github-apps.md) before submitting private input. Saved metadata review links reopen the same review and never reapply it automatically. Use `github_app_connection_request_finish` to explicitly link an accepted grant or cancel a pending access request, and use the request list's cursor to page pending work or retained history.

## Command guides

| Task | Contract |
| --- | --- |
| Find work across repositories and save personal choices | [Overview and triage](overview.md#cli-and-mcp) and [pull request samples](repository-work.md#shared-command-and-bounds) |
| Check linked resources or read saved operational coverage | `repository_coverage` starts the check. `repository_coverage_get` reads retained evidence and progress. [Repository operations](repositories.md#shared-commands-and-bounds) |
| Review repository enrollment or group projects | [Fleet enrollment](fleet-enrollment.md), [project grouping](projects.md#organize-repositories-together), and [workspace transfers](project-transfers.md) |
| Inspect credentials or review maintenance PRs | `repository_credential_coverage` inspects grants without a provider call. [Credential coverage](dependencies.md#inspect-repository-credential-coverage) and [Dependabot schedules](dependencies.md#dependabot-schedules) |
| Submit local observations or agent reports | [Local publishers](publishing.md) and [Activity](activity.md) |
| Configure a receiver and hand off credentials | `hooks_handoff_*` covers the reviewed workflow. Use `hooks_handoff_adopt_file` and `hooks_handoff_export_file` for private local files. [GitHub webhook handoff](github-handoff.md) |
