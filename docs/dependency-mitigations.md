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
| Miniflare, `ws@8.21.0` | `8.23.4` | [Memory exhaustion from automatic pong responses](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) |
| Miniflare and Cloudflare Vite plugin, `ws@8.23.1` | `8.23.4` | [Frame parsing can block the event loop](https://github.com/advisories/GHSA-25qv-j4h4-x525) and [decompression can continue beyond the payload limit](https://github.com/advisories/GHSA-8862-65x6-997w) |
| Workers test adapter, `zod@4.4.3` | `4.6.7` | [Collection-validation memory exhaustion](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) |

The Workers test adapter installs its own copy of Miniflare. Verify both Miniflare requests and the Vite plugin request before retiring any `ws` override.

Keep selectors, lifecycle records and lockfile resolutions aligned. Verify the audit, application tests, portable release build and cover capture when changing the toolchain.

## Documentation selector parsing

In `site/package.json`, `postcss-nested` uses `postcss-selector-parser` 7.2.1 to address [flat selector parsing](https://github.com/advisories/GHSA-rj75-hqrm-r3gf) and [quadratic selector parsing](https://github.com/advisories/GHSA-67xj-gfww-g738). Verify nested CSS processing when changing this override.

SVGO requests `css-select` 6, which requires `domutils` 3. Override that request with [css-select 7](https://github.com/fb55/css-select/releases/tag/v7.0.0) so the lockfile can use [patched domutils](https://github.com/advisories/GHSA-42h4-gpjh-8xhf). Verify SVG style inlining and run `npm --prefix site audit` before removing the override.

Keep SVGO's direct `css-what` override at 8.1.0 for [selector delimiters](https://github.com/advisories/GHSA-4x64-245j-54h4), [parser depth](https://github.com/advisories/GHSA-2xp8-p559-r942), and [serialization depth](https://github.com/advisories/GHSA-9j36-46c5-8qff). The lockfile shares that version with `css-select` 7, which accepts it directly.

## Automation

HQ configures weekly Dependabot updates and groups Cloudflare tools. The dependency-maintenance workflow checks PRs, main-branch pushes, a daily schedule and manual runs. Its lifecycle job runs the app checks, queries upstream release metadata, audits dependencies and retains a bounded report for seven days. The distinct cover-publication job can write its generated cover PR. Dependency updates still need review and integration. Check GitHub's required-check rules to establish merge enforcement.
