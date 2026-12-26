# Project cover

The cover shows the real Projects view with synthetic projects in the isolated development workspace. The capture builds the application, prepares a fresh local D1 database, creates sample projects through the command API, and waits for live updates and fonts before rendering at 1440 x 1000 in the dark theme. No provider observations or production workspace data are used.

```sh
npm ci
npx playwright install chromium
npm run capture:cover
```

The command owns a temporary database and local server, which it removes when finished. It replaces `HQ_E2E_STATE` internally so it cannot reset an existing development or test workspace.

Capture failures report the stage, elapsed time, browser exceptions, console errors, failed HTTP responses, and network failures. Browser exceptions and page crashes stop readiness checks immediately. Diagnostics are bounded and exclude response bodies. Request URLs omit credentials, query strings, and fragments. A missing project link identifies the readiness check that failed; inspect the accompanying diagnostics for the cause before changing its timeout.

Run `npm run test:cover` after installing Chromium to verify successful capture and failure reporting against synthetic browser fixtures. CI runs these checks before generating the cover.

CI regenerates the cover and uploads it for review. On `main`, a changed image opens an auto-merge PR. The publisher checks the bot author, source revision, branch, and image-only diff before starting the normal PR workflows. Auto-merge waits for the required checks.

On pushes, CI compares the full push with its previous tip and refreshes the cover only when the rendering inputs listed in the workflow change. If the previous tip is unavailable, CI renders conservatively. Use a manual run on `main` to refresh after a dependency change. Scheduled runs skip the cover.

Manually dispatched workflows cannot satisfy those checks. PR builds do not publish cover updates. A superseded build leaves publication to the newer source commit.

In repository settings, enable **Allow auto-merge** and **Allow GitHub Actions to create and approve pull requests**. The workflow only creates pull requests; it does not approve reviews or bypass branch protection. Its write permissions are confined to the publication job.

The project cover is rendered at 4x pixel density while preserving its logical viewport, so enlarged previews retain more detail. Higher density does not increase the displayed text size; use zoom to inspect small labels.
