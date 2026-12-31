---
title: GitHub webhook handoff
description: Give a repository administrator private installation instructions and verify the receiver afterward.
---

# GitHub webhook handoff

Use manual handoff when another administrator will install the GitHub webhook. You need live workspace owner access with `secrets:write` and a Hookrelay connection with the relevant provider grants. An external repository can use this flow without HQ enrollment or a local checkout.

## Private handoff

1. Open **Hooks > More > Manual handoff**. Choose the project, exact GitHub repository, profile, and existing destinations. **Activity** covers pushes, workflow activity, and opened/closed pull requests. **Stars** uses star events. **Security alerts** includes code-scanning, Dependabot, and secret-scanning alerts.
2. Check any existing receivers shown for the repository. **Review hook** captures your selections. **Create hook** configures routing and saves a receipt. Inspect any partial associations.
3. Choose **Reveal URL and secret** and share the administrator instructions privately. They include the receiver URL, signing secret, individual events, JSON content type, SSL verification, and active setting. Profiles have distinct URLs and share a signing secret. Adding a profile preserves existing credentials.
4. After the administrator installs and pings the hook, refresh. Check routing, authenticated ping, and notification delivery separately. Verification uses a bounded sample of retained events.

Hide or close the panel to clear revealed values. For a protected backup, **Download private recovery** exports one repository. Move the download into protected storage and set mode 0600, or use the CLI exporter to create a new mode-0600 file directly.

## Adoption and recovery

After interruption, the original actor and credential can open the handoff from **Hooks > Operations** and choose **Reconcile saved operation**. This reads the original provider receipt. Keep unresolved outcomes for investigation.

Use a trusted local client to adopt existing environment-HMAC receivers before adding profiles. Supply every canonical legacy profile. Adoption preserves receiver identities and signing material. Pending rotations, alternate keys, derived automatic authentication, and already-bound records require their owning workflow.

```sh
npm run cli -- schema hooks_handoff_plan
npm run cli -- hook-handoff-adopt -i <safe-selection.json> -m <private-fleet-manifest>
npm run cli -- hook-handoff-export -i <safe-export-selection.json> -o <new-private-export.json>
```

The adoption selection matches `hooks_handoff_plan` and names the first profile and destinations. Use an owner-only regular, non-symlink manifest, then confirm the review with `hooks_handoff_apply`. Export selects `workspaceId`, `connectionId`, and Hookrelay's credential `repositoryId` UUID. Local stdio MCP provides `hooks_handoff_adopt_file` and `hooks_handoff_export_file`. Hosted MCP cannot access client files.

Use Hookrelay's `github:handoff:recovery inspect` and `import` to restore an envelope to its encrypted manifest and optional authoritative routes. Preserve old wrapping keys separately. Missing or corrupt custody returns HTTP 503. Inspect storage and keys before considering credential replacement. [Hookrelay recovery instructions](https://github.com/j-256/hookrelay/blob/main/docs/github-handoff.md)

## Deployment and limits

Deploy compatible Hookrelay with `0011_github_handoffs.sql`, active D1 authority, HTTPS `HOOK_SETUP_ORIGIN`, and protected `HOOK_HANDOFF_KEYS`. Apply HQ migrations and retain private binding and public management protection. The provider credential needs `read` and `handoff`, plus `custody` for private adoption, retrieval, or export.

Handoff creates management and local review records. Combined Free-plan CPU and billable rows are unmeasured. Hookrelay documents its indexed lookup and traffic estimates against official limits checked on 2026-11-05. [Provider estimates](https://github.com/j-256/hookrelay/blob/main/docs/github-handoff.md) and [HQ hosting limits](cloudflare-capacity.md#cloudflare-free-plan-compatibility)

For a loopback demo, run `npm run dev:prepare`, then `HQ_HANDOFF_DEMO=true npm run dev`. The synthetic connection supports manual handoff and the [coverage dashboard](hooks.md#check-repository-coverage). Add example repositories to the development workspace. Use `example/orphan` for an unmatched receiver, `other/outside` for a scope exclusion, `example/renamed` for an unavailable name, and `example/denied` for an unexpected denial. Provider state resets on restart. No GitHub calls are made.
