import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./test-fixture";
import { mockHookPolicies, POLICY_AUTHORITY_ID } from "./hooks-policy-fixture";
import { HOOK_CONNECTION, mockHooks } from "./hooks-fixture";
import { assessHooks, type AuditRepository } from "../shared/hook-audit";

test("coverage shows incomplete and orphaned repositories without enabling unsafe setup", async ({ page }) => {
  await mockHooks(page);
  const repo: AuditRepository = { id: "alpha", fullName: "owner/alpha", linked: [], revision: 1, lifecycle: "active", expectation: "unmanaged" };
  const audit = { authorityId: "a".repeat(32), revision: 1, mode: "active" as const,
    repository: repo.fullName, repositoryId: 123, nodeId: "R_test", observedAt: new Date().toISOString(),
    routes: [], items: [], complete: true };
  const pages: (string | null)[] = [];
  await page.route("**/api/commands/hooks_audit", async route => {
    const { after } = route.request().postDataJSON();
    pages.push(after);
    await route.fulfill({ json: {
      connectionRevision: HOOK_CONNECTION.revision, nextCursor: after ? null : "alpha",
      items: after ? [
        assessHooks({ ...repo, id: "beta", fullName: "owner/beta" }, null, "denied"),
        assessHooks({ ...repo, id: "lost", fullName: "owner/lost" }, { ...audit, repository: "owner/lost", complete: false,
          items: [{ id: 42, events: ["push"], target: "orphan", resourceId: null, active: true, valid: true }] }, "limited"),
      ] : [assessHooks(repo, audit, null)],
    } });
  });
  await page.goto("/hooks?workspace=development&view=coverage");
  const coverage = page.getByRole("region", { name: "Hook coverage" });
  await coverage.getByRole("button", { name: "Scan repositories" }).click();
  await expect(coverage.getByRole("status")).toContainText("Scan complete");
  expect(pages).toEqual([null, "alpha"]);
  await expect(coverage.getByText("No hooks", { exact: true })).toHaveCount(1);
  await expect(coverage.getByText("Access denied", { exact: true })).toBeVisible();
  await expect(coverage.getByText(/denied access to 1 repository/)).toBeVisible();
  await coverage.getByRole("button", { name: "Show unverified repositories" }).click();
  await expect(coverage.getByRole("button", { name: "Unverified 2" })).toHaveAttribute("aria-pressed", "true");
  await expect(coverage.getByText("owner/lost")).toBeVisible();
  await coverage.getByRole("button", { name: "Orphans 1" }).click();
  await expect(coverage.locator(".audit-note")).toHaveCount(0);
  const row = coverage.locator("summary");
  await row.focus();
  await page.keyboard.press("Enter");
  await expect(coverage.getByRole("link", { name: "Webhook #42" })).toHaveAttribute("href", "https://github.com/owner/lost/settings/hooks/42");
  await expect(coverage.getByRole("button", { name: "Add Stars" })).toHaveCount(0);
  expect((await new AxeBuilder({ page }).include(".audit").analyze()).violations).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await coverage.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await coverage.getByRole("button", { name: "All 3" }).click();
  await coverage.getByRole("textbox").fill("alpha");
  await coverage.locator("summary").click();
  await expect(coverage.getByRole("button", { name: "Add Alerts" })).toBeEnabled();
});

test("reports scope and name exclusions without an access warning or setup actions", async ({ page }) => {
  await mockHooks(page);
  const repo: AuditRepository = { id: "excluded", fullName: "other/repo", linked: [], revision: 1, lifecycle: "active", expectation: "required" };
  await page.route("**/api/commands/hooks_audit", route => route.fulfill({ json: {
    connectionRevision: HOOK_CONNECTION.revision, nextCursor: null, items: [
      assessHooks(repo, null, "outside_scope"),
      assessHooks({ ...repo, id: "old", fullName: "owner/old", lifecycle: "archived" }, null, "repository_unavailable"),
    ],
  } }));
  await page.goto("/hooks?workspace=development&view=coverage");
  const coverage = page.getByRole("region", { name: "Hook coverage" });
  await coverage.getByRole("button", { name: "Scan repositories" }).click();
  await expect(coverage.getByRole("status")).toContainText("Scan complete");
  await expect(coverage.locator(".audit-note, [data-tone=warning]")).toHaveCount(0);
  await coverage.getByRole("checkbox", { name: /Flag missing/ }).check();
  for (const label of ["Missing hooks", "Unverified", "Covered"]) {
    await expect(coverage.getByRole("button", { name: label + " 0" })).toBeVisible();
  }
  for (const [label, name, hint] of [
    ["Outside scope", "other/repo", "This connection excludes"],
    ["Repo unavailable", "owner/old", "Check for a rename"],
  ] as const) {
    await coverage.getByRole("button", { name: label + " 1" }).click();
    await expect(coverage.locator("summary")).toContainText(name);
    await coverage.locator("summary").press("Enter");
    await expect(coverage.getByText(hint)).toBeVisible();
    await expect(coverage.getByRole("button", { name: /^(Add|Reinstall) / })).toHaveCount(0);
  }
  await expect(coverage.getByRole("link", { name: "Check repository on GitHub" })).toHaveAttribute("href", "https://github.com/owner/old");
  expect((await new AxeBuilder({ page }).include(".audit").analyze()).violations).toEqual([]);
});

test("returns from profile review to the same choices as coverage refreshes", async ({ page }) => {
  await mockHookPolicies(page);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 300000).toISOString();
  const repo: AuditRepository = { id: "alpha", fullName: "owner/alpha", revision: 1, lifecycle: "active", expectation: "required", linked: [] };
  const authority = { authorityId: POLICY_AUTHORITY_ID, revision: 1, mode: "active" as const };
  const report = { ...authority, repository: repo.fullName, repositoryId: 123, nodeId: "R_test",
    observedAt: now, routes: [], items: [], complete: true };
  await page.route("**/api/commands/hooks_audit", route => route.fulfill({ json: {
    connectionRevision: HOOK_CONNECTION.revision, nextCursor: null, items: [assessHooks(repo, report, null)],
  } }));
  await page.route("**/api/commands/hooks_setup_configuration", route => route.fulfill({ json: {
    configuration: { ...authority, canCreate: true, reason: "ready", observedAt: now },
  } }));
  const review = {
    id: "00000000-0000-4000-8000-000000000075", expiresAt, actorMatches: true,
    repositoryId: repo.id, repositoryName: repo.fullName, connectionId: HOOK_CONNECTION.id, connectionName: HOOK_CONNECTION.name,
    audit: { profile: "stars", repositoryId: report.repositoryId, nodeId: report.nodeId },
    provider: { action: "create", name: "github:owner/alpha:stars", events: ["star"], sinks: ["Test phone"], status: "ready", expiresAt },
  };
  await page.route("**/api/commands/hooks_reconciliation_plan", route => route.fulfill({ json: review }));
  await page.route("**/api/commands/hooks_setup_get", route => route.fulfill({ json: review }));
  await page.goto("/hooks?workspace=development&view=coverage");
  await page.getByRole("button", { name: "Scan repositories" }).click();
  await page.getByRole("button", { name: "Missing hooks 1" }).click();
  await page.locator(".audit-row summary").click();
  const add = page.getByRole("button", { name: "Add Stars" });
  await add.click();
  const phone = page.getByRole("checkbox", { name: /Test phone/ });
  await phone.check();
  report.observedAt = new Date(Date.now() + 1000).toISOString();
  await page.getByRole("button", { name: "Refresh view" }).click();
  await expect(page.locator(".audit-row time")).toHaveAttribute("datetime", report.observedAt);
  await expect(phone).toBeChecked();
  const inspect = page.getByRole("button", { name: "Review installation" });
  await inspect.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Stars for owner/alpha");
  await dialog.getByRole("button", { name: "Back to coverage" }).click();
  await expect(inspect).toBeFocused();
  await expect(phone).toBeChecked();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(add).toBeFocused();
  await expect(phone).toHaveCount(0);
});
