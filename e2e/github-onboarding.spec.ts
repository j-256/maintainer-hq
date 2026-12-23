import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "./test-fixture";
import { fleetFixture } from "./fleet-enrollment-fixture";
import { mockWorkspaceView } from "./workspace-fixture";
import { githubAppPermissions } from "../shared/github-apps";

const overview = "/overview?workspace=development";
async function audit(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const result = await new AxeBuilder({ page })
    .include(".account-import")
    .analyze();
  expect(
    result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
}
for (const [theme, width] of [
  ["light", 1280],
  ["dark", 390],
] as const) {
  test(
    "review a whole account and recover a lost Apply response in " + theme,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.addInitScript(
        (theme) => localStorage.setItem("hq.theme.v1", theme),
        theme,
      );
      const state = await fleetFixture(page);
      state.loseApply = true;
      await page.route("**/api/commands/fleet_account_status", (route) =>
        route.fulfill({
          json: [
            {
              owner: "example",
              sourceId: state.source.id,
              mode: "review",
              policyRevision: 1,
              active: 61,
              enrolled: 1,
              monitored: 1,
              changed: 0,
              absent: 0,
              checkedAt: new Date().toISOString(),
              issue: null,
            },
          ],
        }),
      );
      await page.route("**/api/commands/github_credentials_list", (route) =>
        route.fulfill({ json: [] }),
      );
      await page.route("**/api/commands/fleet_account_scan", (route) =>
        route.fulfill({
          json: {
            owner: "example",
            mode: "review",
            policyRevision: 1,
            grantLimited: false,
            absent: [],
            scanId: "a".repeat(64),
            candidates: [
              state.result.candidates[0],
              ...Array.from({ length: 61 }, (_, i) => ({
                ...state.result.candidates[1],
                key: "repo-" + i,
                provider: {
                  ...state.result.candidates[1].provider,
                  githubId: "repo-" + i,
                  fullName: "example/repo-" + i,
                  fork: i === 1,
                  archived: i === 2,
                },
              })),
            ],
          },
        }),
      );
      await page.goto(overview);
      const link = page.getByRole("link", { name: "Review 60 missing" });
      await link.focus();
      await page.keyboard.press("Enter");
      await expect(
        page.getByLabel("GitHub username or organization"),
      ).toHaveValue("example");
      await page.getByRole("button", { name: "Discover repositories" }).click();
      await expect(
        page.getByRole("heading", { name: "Choose repositories" }),
      ).toBeVisible();
      await expect(
        page.getByLabel("Include example/renamed"),
      ).not.toBeChecked();
      await expect(
        page.getByLabel("Tracking for example/repo-1", { exact: true }),
      ).toHaveValue("watchlist");
      await expect(
        page.getByLabel("Monitor example/repo-2", { exact: true }),
      ).not.toBeChecked();
      await page.getByLabel("Find a repository").fill("repo-59");
      await page.getByLabel("Include example/repo-59").uncheck();
      await page
        .getByText("Customize projects, tracking, and monitoring")
        .click();
      await page
        .getByRole("combobox", { name: "Projects", exact: true })
        .selectOption({ label: "Development" });
      await page
        .getByRole("combobox", { name: "Future repositories" })
        .selectOption("automatic");
      await audit(page);
      await page.getByRole("button", { name: "Prepare review" }).click();
      await expect(
        page.getByRole("heading", { name: "Review import" }),
      ).toBeVisible();
      expect(state.planInputs[0].selections).toHaveLength(60);
      expect(
        state.planInputs[0].selections.every(
          (item) => item.projectId === "development-default",
        ),
      ).toBe(true);
      expect(state.planInputs[0].account?.mode).toBe("automatic");
      expect(state.applyInputs).toHaveLength(0);
      await audit(page);
      await page.reload();
      await page
        .getByRole("button", { name: "Apply reviewed changes" })
        .click();
      await expect(
        page.getByRole("heading", { name: "Import complete" }),
      ).toBeVisible();
      expect(state.applyInputs).toHaveLength(1);
      await expect(
        page.getByRole("link", { name: "Open Overview" }),
      ).toHaveAttribute("href", overview);
    },
  );
}
test("connect an all-repository collection App before any project or source exists", async ({
  page,
}) => {
  const fixture = await fleetFixture(page);
  await mockWorkspaceView(page, (s) => ({
    ...s,
    connections: [],
    projects: [],
    repositories: [],
    observations: [],
  }));
  const app = {
    id: "reader",
    name: "Reader",
    slug: "reader",
    state: "active",
    capabilities: ["collection"],
  };
  const repositories = [
    { id: 33, ownerId: 22, fullName: "example/new", private: true },
  ];
  const grant = {
    id: "grant",
    state: "active",
    repositories,
    workspaceId: "development",
    credentialRef: "grant",
    capabilities: ["collection"],
  };
  const offer = {
    id: "offer",
    targetWorkspaceId: "development",
    grantId: grant.id,
    capabilities: grant.capabilities,
    repositories,
    installationId: 11,
    fingerprint: "a".repeat(64),
  };
  const responses: Record<string, unknown> = {
    fleet_account_status: [],
    github_credentials_list: [],
    github_apps_list: { registrations: [app] },
    github_app_installations_list: {
      items: [
        {
          id: 11,
          account: { id: 22, login: "example" },
          repositorySelection: "all",
          permissions: githubAppPermissions(["collection"]),
        },
      ],
      nextCursor: null,
    },
    github_app_repositories_list: { items: repositories, nextCursor: null },
    github_app_grant_plan: offer,
    github_app_grant_accept: { ...offer, grant },
    github_source_enroll: {
      ...fixture.source,
      enabled: false,
      repositoryIds: [],
    },
    fleet_account_scan: {
      owner: "example",
      scanId: "c".repeat(64),
      policyRevision: 0,
      mode: "review",
      grantLimited: true,
      absent: [],
      candidates: [
        {
          ...fixture.result.candidates[1],
          provider: {
            ...fixture.result.candidates[1].provider,
            fullName: repositories[0].fullName,
          },
        },
      ],
    },
  };
  for (const [name, json] of Object.entries(responses))
    await page.route("**/api/commands/" + name, (route) =>
      route.fulfill({ json }),
    );
  await page.goto(overview);
  await page.getByRole("link", { name: "Connect GitHub" }).click();
  await page.getByLabel("GitHub username or organization").fill("example");
  await page.getByRole("button", { name: "Continue with GitHub" }).click();
  await expect(
    page.getByRole("link", { name: "Install on GitHub" }),
  ).toHaveAttribute("href", "https://github.com/apps/reader/installations/new");
  await page.getByRole("button", { name: "Check GitHub installation" }).click();
  await page.getByRole("button", { name: "Review workspace grant" }).click();
  await expect(page.getByText("example/new (private)")).toBeVisible();
  expect(fixture.calls.some((row) => row.name === "github_source_enroll")).toBe(
    false,
  );
  await page
    .getByRole("button", { name: "Accept and discover repositories" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Choose repositories" }),
  ).toBeVisible();
  expect(
    fixture.calls.find((row) => row.name === "github_source_enroll")?.input
      .source,
  ).toMatchObject({
    credentialRef: "grant",
    repositoryIds: [],
    enabled: false,
  });
  await page.getByRole("button", { name: "Prepare review" }).click();
  await expect(
    page.getByRole("heading", { name: "Review import" }),
  ).toBeVisible();
  expect(fixture.planInputs[0].selections[0]).toMatchObject({
    newProject: true,
    projectId: null,
    collect: true,
  });
  expect(fixture.planInputs[0].account?.mode).toBe("review");
});
test("operators cannot open account discovery by URL", async ({ page }) => {
  const state = await fleetFixture(page, "operator");
  await page.goto(overview + "&connect=1");
  await expect(page.getByText(/A workspace owner with metadata/)).toBeVisible();
  expect(
    state.calls.filter(
      (c) =>
        c.name === "github_credentials_list" ||
        c.name.startsWith("fleet_account"),
    ),
  ).toEqual([]);
});
