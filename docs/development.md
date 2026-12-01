---
title: Local development
description: Run the same HQ application with isolated identity, persistent local state, and synthetic verification.
---

# Local development

From a checkout with Node.js 22.18.0 or newer, install the locked dependencies and prepare the loopback development database.

```bash
npm ci
npm run dev:prepare
npm run dev
```

Open `http://127.0.0.1:5178/activity`. The idempotent seed supplies an isolated owner, while repository health requires observed evidence. The database and journal persist under `.wrangler/state` across restarts. Keep that directory private.

Keep the server on loopback and use synthetic or isolated test credentials. UI credential-storage tests may load a synthetic `PROVIDER_CREDENTIAL_KEYS` keyring from an ignored, owner-only `.dev.vars`. Keep production keys and broad provider tokens out of development. Changing a stored token leaves upstream authorization in effect.

## Verify changes

```bash
npm run check
npm run test:e2e
npm run test:release
```

The checks cover Workers/D1 authorization, revisions, exact retries, evidence, reviewed operations, push, and publication hygiene. Browser tests reset isolated synthetic state on port 5179. Keep them away from `.wrangler/state` and production.

D1 volume tests use `D1_VOLUME_TEST_TIMEOUT_MS` from `test/helpers/timeouts.ts`. If one times out, also inspect the following test for unfinished database work. Ordinary tests use the Vitest default. Application deadlines and capacity assertions remain independent.

To test alongside an interactive preview, give the test run its own state directory and port. `HQ_E2E_STATE` selects both Wrangler's synthetic database state and the E2E Vite cache; it has no effect on production builds or normal development mode. Do not reuse an active preview's state directory. Run one browser test process per state directory and output directory.

```bash
HQ_E2E_STATE=.wrangler/e2e-check HQ_E2E_PORT=5183 npm run test:e2e
```

Install a compatible test browser with `npx playwright install chromium`, or select an existing executable through `HQ_BROWSER_EXECUTABLE`. The same browser configuration supports the packaged production-runtime tests. Tests against synthetic provider responses do not verify live credentials or upstream permissions.

## Build documentation

The documentation site requires Node.js 22.22 or newer.

```bash
npm --prefix site ci
npm run docs:check
npm run docs:dev
```

The site reads the guides and serves a local static search index. See [documentation maintenance](documentation.md) for link, browser, and deployment checks.

## Production is a reviewed deployment

For production, build a reviewed profile-specific artifact with the production identity resolver and verify the protected target. Preserve recovery for D1, keys, bindings, Access, and provider state independently. [Offline release workflow](release.md) and [hosting gates](hosting.md)
