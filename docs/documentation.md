---
title: Documentation maintenance
description: Keep task guides, source contracts, static search, and safe publication in sync with the product.
---

# Documentation maintenance

Edit the canonical Markdown guide under `docs/` when the operator workflow changes. The public site renders these files directly. Use the README to direct readers to their first task.

## Build and preview

Use Node.js 22.22.0 or newer for the site. The application alone supports Node.js 22.18.0 or newer. From a checkout with the application dependencies installed, install the site's locked dependencies and run its checks.

```bash
npm --prefix site ci
npm run docs:check
npm run docs:test:browser
npm run docs:dev
```

Use the production output to verify Pagefind search and the production security policy. Use the dev server for editing.

## Add or revise a guide

1. Give each guide one operator outcome. Start with what the reader needs, what to do, and how to confirm success. Put recovery beside the step that can fail. Move implementation contracts, capacity measurements, and detailed schemas into linked reference material.
2. Choose a descriptive frontmatter `title` and `description`, and keep one first-level heading for source readers. Add the guide to the appropriate sidebar group in `site/astro.config.mjs`. Keep existing page URLs and linked fragments working when moving or renaming material. Use relative Markdown links such as `projects.md#recovery`.
3. Distinguish configured connections and observed results from supported and planned capabilities. Use one paragraph per source line, plain punctuation, descriptive link labels, and the shared type scale. Only explicitly published repository assets such as the synthetic import example are available on the site.
4. Test links including fragments, code and tables at mobile widths, keyboard navigation, both themes, search and empty results, and the 404 page. Search only the public static index.

## Public deployment boundary

The docs site serves `docs.hq.lasers.app`. The product hostname `hq.lasers.app` uses a path- and query-preserving HTTP 307 redirect to it. The protected application at `repos.j-256.dev` is a separate deployment.

For approved publication, configure the saved installation profile, install both locked dependency sets and Playwright's Chromium, and use the wrapper from the checkout. [Deployment prerequisites](release.md#deploy-an-existing-installation)

```sh
npm run docs:deploy -- --dry-run
```

The dry run typechecks, builds, and browser-tests on an isolated port. It checks the artifact against Free-plan file limits, seals a private copy, and prepares the Wrangler upload locally. After approval to publish to the configured account, run the live command.

```sh
npm run docs:deploy
```

| Stage | Verify |
| --- | --- |
| Before upload | Supply `CLOUDFLARE_API_TOKEN`. The wrapper verifies the existing docs hostname belongs to the expected `hq-docs` Worker, alternate ingress is disabled, and there are no unexpected bindings. Its portable configuration strips routes from `site/wrangler.jsonc`. The low-level `npx wrangler deploy --config site/wrangler.jsonc` can attach a hostname and bypasses these checks. |
| Serving version | The wrapper records the previous deployment, uploads with a unique tag, verifies the serving version, and checks the homepage, release guide, search asset, missing page, and headers. The site uses only static assets and needs no HQ database, runtime credential, or command endpoint. |
| Browser and routing | Verify the live certificate, redirect, links, search, and headers. The generated CSP hashes rendered scripts, permits WebAssembly for local search, and excludes JavaScript string evaluation. Preserve framing, referrer, and content-type headers. Keep third-party analytics and fonts out. Review hostname attachment, redirects, and injection policy separately for the exact host. |
| Recovery | Retain the previous sealed artifact and routing state. For receipts, locks, and interrupted uploads, follow the [deployment recovery procedure](release.md#deploy-an-existing-installation). |

## Free-plan posture

This surface is static documentation, independent of HQ's scheduled collection and D1 costs. Cloudflare documents ordinary static asset requests as free and unlimited; serving the guides and local search needs no application CPU or database calls. Worker caching or adding executable middleware can change billing, so do not carry that claim into a modified deployment without rechecking [static asset billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).

Keep the generated site within Free's static-file and per-file limits and check its artifact inventory during verification. A Paid account is not permission to omit that check. Search traffic downloads static index fragments; it is not a per-search HQ API invocation. The application has independently documented [Free-plan exceedances](cloudflare-capacity.md#cloudflare-free-plan-compatibility).

## Keep private context private

Use synthetic examples. Audit generated files for credentials, signed URLs, private workspace screenshots or inventories, raw provider bodies, deployment exports, machine paths, and operator recovery notes.
