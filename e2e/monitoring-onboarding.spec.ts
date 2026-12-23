import { expect, test, type Page } from "./test-fixture";
import AxeBuilder from "@axe-core/playwright";
import {
  mockMonitoring,
  MONITOR_REPOSITORIES,
  MONITOR_TARGET,
} from "./monitoring-fixture";

const monitoring = "/monitoring?workspace=development";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test("an owner can recover missing setup and check a specific provider before saving", async ({
  page,
}) => {
  const state = await mockMonitoring(page, { empty: true });
  state.providers = [];
  await page.goto(monitoring);
  await expect(page.getByText("No approved provider")).toBeVisible();
  await expect(page.getByRole("link", { name: "Setup guide" })).toHaveAttribute(
    "href",
    /hooks-monitoring-reference\/#deploy-monitoring-support$/,
  );
  await expect(
    page.getByRole("navigation", { name: "Monitoring views" }),
  ).toHaveCount(0);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await button(page, "Copy request").click();
  const request = await page.evaluate(() => navigator.clipboard.readText());
  expect(request).toContain("workspace development");
  expect(request).toContain("read access");
  state.providers.push({ id: "primary", name: "Primary", available: false });
  await button(page, "Check again").click();
  await expect(page.getByText("Private binding unavailable")).toBeVisible();
  state.providers[0]!.available = true;
  state.providers.push({ id: "backup", name: "Backup", available: true });
  await button(page, "Check again").click();
  await button(page, "Connect Endpoint Monitor").click();
  await expect(button(page, "Check access")).toBeDisabled();
  const provider = page.getByRole("combobox", { name: "Provider reference" });
  await provider.click();
  await page.getByRole("option", { name: "Primary" }).click();
  state.denied = true;
  await button(page, "Check access").click();
  await expect(page.getByRole("alert")).toContainText("invalid or expired");
  await expect(button(page, "Save connection")).toHaveCount(0);
  state.denied = false;
  await button(page, "Check access").click();
  await expect(page.getByText("Access verified")).toBeVisible();
  await provider.click();
  await page.getByRole("option", { name: "Backup" }).click();
  await expect(button(page, "Save connection")).toHaveCount(0);
  await button(page, "Check access").click();
  await expect(button(page, "Save connection")).toBeEnabled();
  expect(
    state.calls
      .filter((item) => item.name === "monitoring_provider_check")
      .at(-1)?.input,
  ).toEqual({ workspaceId: "development", providerRef: "backup" });
  expect(state.connections).toHaveLength(0);
  await button(page, "Save connection").click();
  await expect(button(page, MONITOR_TARGET.id)).toBeVisible();
  expect(state.connections[0]?.providerRef).toBe("backup");
  expect(state.calls.some((item) => item.name === "monitoring_probe")).toBe(
    false,
  );
});

test("a rejected credential hides cached evidence until access is restored", async ({
  page,
}) => {
  await page.clock.install();
  const state = await mockMonitoring(page);
  await page.goto(monitoring);
  await expect(button(page, MONITOR_TARGET.id)).toBeVisible();
  state.denied = true;
  await page.clock.runFor(61000);
  await expect(page.getByRole("alert")).toContainText("invalid or expired");
  await expect(page.getByText("Access verified")).toHaveCount(0);
  await expect(page.locator(".hook-metrics")).toHaveCount(0);
  await expect(button(page, "Add target")).toHaveCount(0);
  await expect(button(page, "Review connection")).toBeVisible();
  await expect(button(page, "Copy request")).toBeVisible();
  state.denied = false;
  await button(page, "Retry provider summary").click();
  await expect(button(page, MONITOR_TARGET.id)).toBeVisible();
  await expect(page.getByText("Access verified")).toBeVisible();
  expect(state.applies).toBe(0);
});

test("viewers see the owner handoff without requesting the private provider catalog", async ({
  page,
}) => {
  const state = await mockMonitoring(page, { empty: true, viewer: true });
  await page.goto(monitoring);
  await expect(
    page.getByText("Ask a workspace owner to connect Endpoint Monitor."),
  ).toBeVisible();
  await expect(button(page, "Connect Endpoint Monitor")).toHaveCount(0);
  expect(state.calls.some((item) => item.name === "monitoring_providers")).toBe(
    false,
  );
});

test("connect, review a first endpoint, and link it to the originating repository", async ({
  page,
}) => {
  const state = await mockMonitoring(page, { empty: true });
  state.configuration.targets = [];
  const repository = MONITOR_REPOSITORIES[0]!;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(monitoring + "&repository=" + repository.id);
  await button(page, "Connect Endpoint Monitor").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Connection name")).toHaveValue(
    "Synthetic provider",
  );
  await button(page, "Check access").click();
  await expect(page.getByText(/0 targets found/)).toBeVisible();
  expect(state.connections).toHaveLength(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await button(page, "Save connection").click();
  await expect(
    page.getByRole("heading", { name: "No targets configured" }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Search monitor targets" }),
  ).toHaveCount(0);
  await expect(button(page, "Add first target")).toBeInViewport();
  await button(page, "Add first target").click();
  const url = page.getByRole("textbox", { name: "Endpoint URL", exact: true });
  const id = page.getByRole("textbox", { name: "Target ID", exact: true });
  await expect(button(page, "Load saved configuration")).toHaveCount(0);
  await url.fill("https://status.example.com/ready");
  await expect(id).toHaveValue("status-example-com");
  await id.fill("api-health");
  await url.fill("https://status.example.com/health");
  await expect(id).toHaveValue("api-health");
  await page.locator("#monitor-statuses").fill("200");
  await button(page, "Review changes").click();
  await expect(button(page, "Confirm change")).toBeEnabled();
  const proposed = page.getByRole("region", { name: "New target" });
  await expect(proposed).toContainText("api-health");
  await expect(proposed).toContainText("https://status.example.com/health");
  await expect(proposed).toContainText("200");
  expect(state.applies).toBe(0);
  expect(state.review?.change).toMatchObject({
    action: "create",
    targetId: "api-health",
    target: { expectedStatuses: [200] },
  });
  await button(page, "Confirm change").click();
  await button(page, "View target").click();
  await button(page, "Link repository").click();
  await expect(
    page.getByRole("checkbox", { name: /example\/hq/ }),
  ).toBeChecked();
  await button(page, "Save links").click();
  await expect(
    page.getByRole("group", { name: "Related repositories" }),
  ).toContainText(repository.fullName);
  expect(state.links.get("monitor/api-health")?.repositoryIds).toEqual([
    repository.id,
  ]);
  expect(
    state.calls.find((item) => item.name === "resource_repositories_save")
      ?.input,
  ).toMatchObject({
    connectionId: state.connections[0]!.id,
    resourceKey: "api-health",
  });
  expect(state.applies).toBe(1);
  expect(state.calls.some((item) => item.name === "monitoring_probe")).toBe(
    false,
  );
});

test("Overview offers setup without querying providers until Monitoring opens", async ({
  page,
}) => {
  const state = await mockMonitoring(page, { empty: true });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/overview?workspace=development");
  const link = page.getByRole("link", {
    name: "Set up monitoring",
    exact: true,
  });
  await expect(link).toBeVisible();
  expect(state.calls.some((call) => call.name === "monitoring_providers")).toBe(
    false,
  );
  await link.click();
  await expect(button(page, "Connect Endpoint Monitor")).toBeVisible();
  await expect(page).toHaveURL(/\/monitoring\?workspace=development/);
});

test("re-enabling a connection requires a recent check and retains the draft after a conflict", async ({
  page,
}) => {
  await page.clock.install();
  const state = await mockMonitoring(page);
  state.connections[0]!.enabled = false;
  await page.goto(monitoring);
  await button(page, "Review connection").click();
  await page.getByRole("checkbox", { name: "Enabled in HQ" }).check();
  await page.getByLabel("Connection name").fill("Reviewed connection");
  await button(page, "Check access").click();
  await expect(button(page, "Save connection")).toBeEnabled();
  await page.clock.runFor(61000);
  await expect(button(page, "Save connection")).toHaveCount(0);
  await button(page, "Check access").click();
  state.conflict = true;
  await button(page, "Save connection").click();
  await expect(page.getByRole("alert")).toContainText("Settings changed");
  await expect(page.getByLabel("Connection name")).toHaveValue(
    "Reviewed connection",
  );
  expect(state.connections[0]?.enabled).toBe(false);
  expect(state.calls.some((call) => call.name === "monitoring_snapshot")).toBe(
    false,
  );
});
