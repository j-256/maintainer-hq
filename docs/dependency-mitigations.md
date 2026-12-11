---
title: HQ dependency mitigations
description: Maintain the overrides in HQ's own application and documentation toolchains.
---

# HQ dependency mitigations

When updating an HQ toolchain, compare the installed parents and lockfile resolutions with `.maintainer-hq/dependencies.json`. A new upstream release can coexist with an older parent in the test or documentation tree. Remove a selector only after every affected installed parent has adopted a safe request and regenerated lockfiles pass the [lifecycle checks](dependencies.md#run-the-checks).

## HQ's Sharp mitigation

The application's Miniflare override replaces `sharp@0.35.2` with `0.35.5` for patched native decoders. Sharp belongs to HQ's development and test toolchain. Update the policy and matching native lock packages together. Preserve the selected Cloudflare toolchain when addressing audit findings. [libheif advisory](https://github.com/advisories/GHSA-rgj7-g3m4-5g8c) and [librsvg advisory](https://github.com/advisories/GHSA-wq5f-xc86-pv6w).

## Cloudflare toolchain parsing

| Parent and request | Replacement | Reason |
| --- | --- | --- |
| Miniflare, `undici@7.29.0` | `7.30.1` | [Response content-encoding failure](https://github.com/advisories/GHSA-xjj6-f33q-929c) |
| Miniflare, `ws@8.21.0` | `8.23.1` | [Memory exhaustion from automatic pong responses](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) |
| Workers test adapter, `zod@4.4.3` | `4.6.7` | [Collection-validation memory exhaustion](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) |

Cloudflare Vite plugin 1.72.1 requests patched `ws@8.23.1` directly. Its retired override remains in the lifecycle policy to detect regressions.

Keep selectors, lifecycle records and lockfile resolutions aligned. Verify the audit, application tests, portable release build and cover capture when changing the toolchain.

## Documentation selector parsing

In `site/package.json`, `postcss-nested` overrides `postcss-selector-parser@6.1.2` with `7.1.6`. Verify nested CSS processing and the documentation checks after changes. [Parser advisory](https://github.com/advisories/GHSA-rj75-hqrm-r3gf) and [version 7 iterator change](https://github.com/postcss/postcss-selector-parser/releases/tag/v7.0.0).

Astro uses SVGO and css-select to process SVG selectors. Override their css-what 7 requests with 8.1.0 until both parents adopt patched versions. Verify the documentation build and audit after changing either override. [Selector parsing advisory](https://github.com/advisories/GHSA-4x64-245j-54h4), [parser depth advisory](https://github.com/advisories/GHSA-2xp8-p559-r942), and [serialization depth advisory](https://github.com/advisories/GHSA-9j36-46c5-8qff).

## Automation

HQ configures weekly Dependabot updates and groups Cloudflare tools. The dependency-maintenance workflow checks PRs, main-branch pushes, a daily schedule and manual runs. Its lifecycle job runs the app checks, queries upstream release metadata, audits dependencies and retains a bounded report for seven days. The distinct cover-publication job can write its generated cover PR. Dependency updates still need review and integration. Check GitHub's required-check rules to establish merge enforcement.
