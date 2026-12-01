import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./test-fixture";
import { coverageFixture } from "./github-coverage-fixture";
import { mockWorkspaceView } from "./workspace-fixture";
import { githubAppPermissions } from "../shared/github-apps";
import { githubEvidenceSchema } from "../shared/github-evidence";
import type { GitHubRefresh, GitHubSource } from "../shared/github";

const COVERAGE = "/settings/github?workspace=development";
const repositories = ["coverage-2", "coverage-8"];
const app = {
  id: "collect-app",
  name: "Evidence reader",
  slug: "evidence-reader",
  appId: 101,
  state: "active",
  revision: 1,
  capabilities: ["collection"],
};
const providerRepos = [
  { id: 202, fullName: "example/service-02", ownerId: 99, private: false },
  { id: 208, fullName: "example/service-08", ownerId: 99, private: false },
];
const account = { id: 99, login: "example", type: "Organization" };

test("carries scope from Coverage to a reviewed grant, connection, and exact receipt", async ({
  page,
}) => {
  const fixture = coverageFixture();
  let source: GitHubSource | undefined;
  let grant: object | undefined;
  let refresh: GitHubRefresh | undefined;
  let repositorySelection = "all";
  await mockWorkspaceView(page, (snapshot) => ({
    ...snapshot,
    repositories: fixture.repositories,
    connections: [...fixture.sources, ...(source ? [source] : [])],
    observations: fixture.observations,
  }));
  await page.route("**/api/commands/github_coverage", (route) =>
    route.fulfill({ json: fixture.response(route.request().postDataJSON()) }),
  );
  await page.route("**/api/commands/github_apps_list", (route) =>
    route.fulfill({ json: { registrations: [app], limited: false } }),
  );
  await page.route("**/api/commands/github_app_grant_list", (route) =>
    route.fulfill({
      json: { grants: grant ? [grant] : [], offers: [], limited: false },
    }),
  );
  await page.route("**/api/commands/github_app_installations_list", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: 303,
            appId: 101,
            account,
            suspendedAt: null,
            repositorySelection,
            permissions: githubAppPermissions(["collection"]),
          },
        ],
        nextCursor: null,
      },
    }),
  );
  await page.route("**/api/commands/github_app_repositories_list", (route) =>
    route.fulfill({ json: { items: providerRepos, nextCursor: null } }),
  );
  await page.route("**/api/commands/github_credentials_list", (route) =>
    route.fulfill({
      json: grant ? [{ id: "grant-ref", kind: "app", available: true }] : [],
    }),
  );
  const review = {
    id: "review",
    fingerprint: "fingerprint",
    targetWorkspaceId: "development",
    registrationId: app.id,
    installationId: 303,
    grantId: "grant",
    revision: 0,
    repositories: providerRepos,
    capabilities: ["collection"],
    kind: "offer",
    state: "offered",
    expiresAt: "2099-01-01T00:00:00Z",
    grantExpiresAt: null,
    grant: null,
  };
  await page.route("**/api/commands/github_app_grant_plan", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      registrationId: app.id,
      installationId: 303,
      repositoryIds: [202, 208],
      capabilities: ["collection"],
    });
    await route.fulfill({ json: review });
  });
  await page.route("**/api/commands/github_app_grant_accept", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      planId: review.id,
      fingerprint: review.fingerprint,
    });
    grant = {
      id: "grant",
      workspaceId: "development",
      credentialRef: "grant-ref",
      registrationId: app.id,
      appId: 101,
      appName: app.name,
      installationId: 303,
      account,
      repositories: providerRepos,
      capabilities: ["collection"],
      state: "active",
      revision: 1,
      expiresAt: null,
    };
    await route.fulfill({ json: { ...review, state: "active", grant } });
  });
  await page.route("**/api/commands/github_source_enroll", async (route) => {
    const input = route.request().postDataJSON();
    expect(input.source).toMatchObject({
      repositoryIds: repositories,
      credentialRef: "grant-ref",
      enabled: true,
    });
    source = {
      ...fixture.sources[0],
      ...input.source,
      id: input.sourceId,
      revision: 1,
      lastAttemptAt: null,
      lastSuccessAt: null,
      github: {
        ...fixture.sources[0].github,
        credentialRef: "grant-ref",
        lastRefreshId: null,
      },
    } as GitHubSource;
    await route.fulfill({ json: source });
  });
  await page.route("**/api/commands/github_refresh", async (route) => {
    const input = route.request().postDataJSON();
    expect(input.sourceId).toBe(source!.id);
    const receipt = fixture.receipt(fixture.sources[0].id);
    refresh = {
      ...receipt,
      id: input.refreshId,
      sourceId: source!.id,
      sourceRevision: source!.revision,
      items: receipt
        .items!.filter((item) => repositories.includes(item.repositoryId))
        .map((item) => ({
          ...item,
          evidence: githubEvidenceSchema.parse(
            fixture.observations.find(
              (observation) =>
                observation.sourceId === fixture.sources[0].id &&
                observation.resourceId === item.repositoryId,
            )?.details?.github,
          ),
        })),
    };
    await route.fulfill({ json: refresh });
  });
  await page.route("**/api/commands/github_refresh_get", (route) => {
    const input = route.request().postDataJSON();
    expect(input).toMatchObject({
      sourceId: source!.id,
      refreshId: refresh!.id,
    });
    return route.fulfill({ json: refresh });
  });

  await page.goto(COVERAGE);
  const selection = page.getByRole("checkbox", {
    name: "Select example/service-02 for alert access",
  });
  await selection.focus();
  await page.keyboard.press("Space");
  await expect(selection).toBeChecked();
  await page
    .getByRole("checkbox", {
      name: "Select example/service-08 for alert access",
    })
    .check();
  await page
    .getByRole("button", { name: "Set up alert access for 2 repositories" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Set up alert access" }),
  ).toBeFocused();
  await page.reload();
  await expect(
    page.getByRole("link", { name: "Install on GitHub" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/apps/evidence-reader/installations/new",
  );
  await page.getByRole("button", { name: "Check GitHub installation" }).click();
  await expect(
    page.getByText(/This installation covers all repositories/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Review workspace grant" }),
  ).toHaveCount(0);
  repositorySelection = "selected";
  await page.getByRole("button", { name: "Check GitHub installation" }).click();
  await page.getByRole("button", { name: "Review workspace grant" }).click();
  await expect(
    page.getByRole("button", { name: "Accept workspace grant" }),
  ).toBeVisible();
  expect(grant).toBeUndefined();
  await page.getByRole("button", { name: "Accept workspace grant" }).click();
  await page.getByRole("button", { name: "Save connection" }).click();
  await page.getByRole("button", { name: "Refresh GitHub evidence" }).click();
  const results = page.getByRole("region", { name: "Alert access results" });
  await expect(results.getByText("example/service-02")).toBeVisible();
  await expect(results.getByText("example/service-08")).toBeVisible();
  await expect(results.getByText("Unavailable", { exact: true })).toBeVisible();
  await expect(results.getByText("Read failed", { exact: true })).toBeVisible();
});

test("explains the setup prerequisite before sending an owner to GitHub", async ({
  page,
}) => {
  const fixture = coverageFixture();
  await mockWorkspaceView(page, (snapshot) => ({
    ...snapshot,
    repositories: fixture.repositories,
    connections: fixture.sources,
    observations: fixture.observations,
  }));
  await page.route("**/api/commands/github_coverage", (route) =>
    route.fulfill({ json: fixture.response(route.request().postDataJSON()) }),
  );
  await page.route("**/api/commands/github_app_grant_list", (route) =>
    route.fulfill({ json: { grants: [], offers: [], limited: false } }),
  );
  await page.route("**/api/commands/github_apps_list", (route) =>
    route.fulfill({
      status: 403,
      json: { error: { code: "forbidden", message: "Setup permit required." } },
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("hq.theme.v1", "dark"));
  await page.goto(COVERAGE);
  await page
    .getByRole("checkbox", {
      name: "Select example/service-02 for alert access",
    })
    .check();
  await page
    .getByRole("button", { name: "Set up alert access for 1 repository" })
    .click();

  await expect(
    page.getByText("A deployment setup operator is needed to continue."),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Install on GitHub" }),
  ).toHaveCount(0);
  await expect(page.locator("html")).toHaveClass(/dark/);
  const setup = page.getByRole("region", { name: "Set up alert access" });
  await expect(setup).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  const audit = await new AxeBuilder({ page })
    .include(".github-alert-access")
    .analyze();
  expect(audit.violations).toEqual([]);
});

test("returns a newly registered App to the same setup with repository scope intact", async ({
  page,
}) => {
  const fixture = coverageFixture();
  await mockWorkspaceView(page, (snapshot) => ({
    ...snapshot,
    repositories: fixture.repositories,
    connections: fixture.sources,
    observations: fixture.observations,
  }));
  await page.route("**/api/commands/github_coverage", (route) =>
    route.fulfill({ json: fixture.response(route.request().postDataJSON()) }),
  );
  await page.route("**/api/commands/github_apps_list", (route) =>
    route.fulfill({ json: { registrations: [], limited: false } }),
  );
  await page.route("**/api/commands/github_app_grant_list", (route) =>
    route.fulfill({ json: { grants: [], offers: [], limited: false } }),
  );
  let returned = false;
  const attempt = {
    id: "new-app-attempt",
    registrationId: app.id,
    state: "pending",
    browserUrl: "/mock-github-ceremony",
    registration: null,
    recovery: "none",
    expiresAt: "2099-01-01T00:00:00Z",
  };
  await page.route("**/api/commands/github_app_manifest_start", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      account: { login: "example", type: "Organization" },
      capabilities: ["collection"],
      visibility: "private",
    });
    return route.fulfill({ json: attempt });
  });
  await page.route("**/mock-github-ceremony", (route) => {
    returned = true;
    return route.fulfill({
      status: 303,
      headers: {
        location:
          "/settings?githubAppOutcome=complete&githubAppWorkspace=development&githubAppAttempt=new-app-attempt",
      },
    });
  });
  await page.route("**/api/commands/github_app_manifest_get", (route) =>
    route.fulfill({
      json: returned
        ? { ...attempt, state: "complete", registration: app }
        : attempt,
    }),
  );
  await page.goto(COVERAGE);
  await page
    .getByRole("row", { name: /example\/service-02/ })
    .getByRole("button", { name: "Set up alert access" })
    .click();
  await page.getByRole("button", { name: "Register a collection App" }).click();
  await page.getByLabel("App name").fill("Evidence reader");
  await page.getByLabel("Account type").selectOption("Organization");
  await page
    .getByRole("button", { name: "Prepare GitHub registration" })
    .click();
  await expect(page).toHaveURL(/alertAttempt=new-app-attempt/);
  await page.reload();
  await page
    .getByRole("link", { name: "Continue to GitHub registration" })
    .click();
  await page.getByRole("link", { name: "Resume alert access setup" }).click();
  await expect(
    page.getByRole("list", { name: "Selected repositories" }),
  ).toHaveText("example/service-02");
  await expect(
    page.getByRole("link", { name: "Install on GitHub" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/apps/evidence-reader/installations/new",
  );
});

test("resumes an exact offer from another workspace and opens an active scheduled receipt", async ({
  page,
}) => {
  const fixture = coverageFixture();
  let accepted = false;
  const offer = {
    id: "external-offer",
    fingerprint: "external-fingerprint",
    targetWorkspaceId: "development",
    registrationId: app.id,
    installationId: 303,
    grantId: "external-grant",
    kind: "offer",
    state: "offered",
    expiresAt: "2099-01-01T00:00:00Z",
    grantExpiresAt: null,
    repositories: providerRepos,
    capabilities: ["collection"],
    grant: null,
  };
  const grant = {
    id: "external-grant",
    workspaceId: "development",
    credentialRef: "external-ref",
    appName: app.name,
    account,
    repositories: providerRepos,
    capabilities: ["collection"],
    state: "active",
    expiresAt: null,
  };
  const source = {
    ...fixture.sources[0],
    id: "ready-connection",
    repositoryIds: repositories,
    github: {
      ...fixture.sources[0].github,
      credentialRef: "external-ref",
      activeRefreshId: "scheduled-receipt",
    },
  };
  await mockWorkspaceView(page, (snapshot) => ({
    ...snapshot,
    repositories: fixture.repositories,
    connections: [source],
  }));
  await page.route("**/api/commands/github_app_grant_list", (route) =>
    route.fulfill({
      json: {
        grants: accepted ? [grant] : [],
        offers: accepted ? [] : [offer],
        limited: false,
      },
    }),
  );
  await page.route("**/api/commands/github_app_grant_accept", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      planId: offer.id,
      fingerprint: offer.fingerprint,
    });
    accepted = true;
    return route.fulfill({ json: { ...offer, grant, state: "active" } });
  });
  await page.route("**/api/commands/github_credentials_list", (route) =>
    route.fulfill({
      json: [{ id: "external-ref", kind: "app", available: true }],
    }),
  );
  await page.route("**/api/commands/github_refresh_get", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      sourceId: source.id,
      refreshId: "scheduled-receipt",
    });
    return route.fulfill({
      json: {
        ...fixture.receipt(fixture.sources[0].id),
        id: "scheduled-receipt",
        sourceId: source.id,
        sourceRevision: source.revision,
        summary: "Scheduled receipt read",
      },
    });
  });
  const writes: string[] = [];
  page.on("request", (request) => {
    const command = request.url().split("/").at(-1);
    if (
      command &&
      ["github_apps_list", "github_source_enroll", "github_refresh"].includes(
        command,
      )
    )
      writes.push(command);
  });
  await page.goto(
    COVERAGE +
      "&alertSetup=other-setup&alertRepository=coverage-2&alertRepository=coverage-8",
  );
  await page.getByRole("button", { name: "Accept workspace grant" }).click();
  await expect(
    page.getByRole("heading", { name: "Verify alert access" }),
  ).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Refresh GitHub evidence" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "View active refresh" }).click();
  await expect(page).toHaveURL(
    /alertSource=ready-connection&alertRefresh=scheduled-receipt/,
  );
  await page.reload();
  await expect(page.getByText("Scheduled receipt read")).toBeVisible();
  expect(writes).toEqual([]);
});
