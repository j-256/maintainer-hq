---
title: Integration availability
description: Find the connection and upstream access each workspace task needs.
---

# Integration availability

## Choose the right connection

| To do this | Set up | Open |
| --- | --- | --- |
| Collect repository, CI, and security evidence | Select enrolled repositories and an accepted GitHub App grant or a dedicated read credential | [GitHub evidence](github.md) |
| Report checkout state | Enroll a publisher source and issue its expiring source credential | [Local publishing](publishing.md) |
| Inspect deliveries, change routing, or manage GitHub hooks | Enroll a private Hookrelay binding and grant the specific provider capabilities | [Hooks](hooks.md) |
| Check endpoints, edit targets, or triage incidents | Enroll Endpoint Monitor and grant read, probe, configure, or triage access as needed | [Monitoring](monitoring.md) |
| Inventory or change GitHub Actions configuration | Select an App grant or dedicated credential with the matching Secrets, Variables, or Environments permission | [Secrets and variables](secrets.md) |
| Inventory or distribute Cloudflare Worker configuration | Select approved Workers and a dedicated Workers Scripts credential. Each accepted secret change activates a deployment. | [Cloudflare Workers Secrets](secrets.md#cloudflare-workers-secrets) |

Workspace membership, resource enrollment, and provider permission all apply. Linking a resource to a project or repository makes it easier to find. A local publisher can submit observations only for its source.

## Secret values are not inventory

Inventory shows secret names and values the provider classifies as non-secret. Only explicitly managed GitHub variables retain a desired value in HQ. Supply secret values from a trusted source when distributing them. An observed name cannot verify the value or its runtime use.

HQ has no reusable secret vault or automatic spending shutoff.
