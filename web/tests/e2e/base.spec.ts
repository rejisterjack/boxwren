import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
const local = "http://127.0.0.1:3198";
let server: ChildProcess, dir: string;
test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "bw-browser-"));
  server = spawn("../target/release/boxwren-server", [], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "test",
      BOXWREN_DB: join(dir, "test.sqlite"),
      BOXWREN_LISTEN: "127.0.0.1:3198",
    },
    stdio: "ignore",
  });
  await expect
    .poll(
      async () =>
        server.exitCode === null &&
        (await fetch(local + "/readyz")
          .then((r) => r.ok)
          .catch(() => false)),
    )
    .toBe(true);
});
test.afterAll(async () => {
  if (server?.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  if (dir) await rm(dir, { recursive: true, force: true });
});
test("production demo, cancellation and theme", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: /Pure Compute/ }).click();
  await page.getByRole("button", { name: "Run Scenario" }).click();
  await expect(page.getByText(/Guest returned 4/)).toBeVisible();
  await page.getByRole("tab", { name: /Runaway/ }).click();
  await page.getByRole("button", { name: "Run kill example" }).click();
  await expect(page.getByText(/SIGINT reached/)).toBeVisible();
  await page.getByLabel("Theme", { exact: true }).selectOption("light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});
test("operator rotation, run, reload and sign out", async ({ page }) => {
  await page.route("**/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/v1/options") return route.continue();
    if (path === "/v1/runs" && route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body.wait).toBe(false);
      // Give the human-interrupt fixture enough fuel to outlive browser scheduling.
      if (body.wasm_text.includes("loop")) {
        const res = await route.fetch({
          url: local + path,
          postData: { ...body, fuel: 1000000000000, wall_ms: 10000 },
        });
        return route.fulfill({ response: res });
      }
    }
    const res = await route.fetch({ url: local + path });
    await route.fulfill({ response: res });
  });
  await page.goto("/dashboard");
  await page.locator("#token").fill("invalid");
  await page.getByRole("button", { name: "Use existing key" }).click();
  await expect(page.getByText(/Could not validate/)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("boxwren_api_key"))).toBeNull();
  await page.locator("#email").fill("operator@example.org");
  await page.getByRole("button", { name: /Create Account/ }).click();
  await expect(page.getByText(/operator@example.org/)).toBeVisible();
  await page.getByRole("button", { name: /Issue New/ }).click();
  await expect(page.getByText("dashboard", { exact: true })).toBeVisible();
  const issued = await page
    .locator("code")
    .filter({ hasText: /^bw_[a-f0-9]{48}$/ })
    .innerText();
  await page.locator("#replacement").fill(issued);
  await page.getByRole("button", { name: "Verify and switch" }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("boxwren_api_key"))).toBe(issued);
  await expect(page.getByText(issued, { exact: true })).toHaveCount(0);
  const revoke = page.getByRole("row").filter({ hasText: "default" }).getByRole("button", { name: "Revoke" });
  await revoke.click();
  await expect(revoke).toHaveCount(0);
  await page.locator("form:has(textarea) button[type=submit]").click();
  await expect(page.locator("pre").filter({ hasText: /"return_value": 4/ })).toBeVisible({ timeout: 12000 });
  await page.locator("textarea").fill('(module (func (export "run") (loop br 0)))');
  await page.locator("form:has(textarea) button[type=submit]").click();
  await page.getByRole("button", { name: "Stop run" }).click();
  await expect(page.locator("pre").filter({ hasText: /"kind": "killed"/ })).toBeVisible({ timeout: 12000 });
  await page.reload();
  await expect(page.getByText(/operator@example.org/)).toBeVisible();
  await page.getByRole("button", { name: "Sign Out" }).click();
  await expect(page.locator("#token")).toBeVisible();
});
for (const url of ["/", "/dashboard"])
  test("accessibility " + url, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 840 });
      const result = await new AxeBuilder({ page }).analyze();
      const findings = result.violations
        .filter((v) => ["critical", "serious"].includes(v.impact || ""))
        .map((v) => [v.id, v.nodes.slice(0, 8).map((n) => [n.target, n.failureSummary])]);
      expect.soft(findings).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
test("mobile and desktop light theme accessibility", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Theme", { exact: true }).selectOption("system");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  for (const url of ["/", "/dashboard"]) {
    await page.goto(url);
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 840 });
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect
        .soft(
          violations
            .filter((v) => ["serious", "critical"].includes(v.impact || ""))
            .map((v) => [v.id, v.nodes.map((n) => n.target)]),
        )
        .toEqual([]);
    }
  }
});

test("demo handles throttling and outages without displaying private errors", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: /Pure Compute/ }).click();
  const run = page.getByRole("button", { name: "Run Scenario" });
  for (const status of [429, 503]) {
    await page.route("**/v1/demo", (route) => route.fulfill({ status, body: "private-failure" }), {
      times: 1,
    });
    await run.click();
    await expect(page.getByText(status === 429 ? /rate limit reached/ : /Demo unavailable/)).toBeVisible();
    await expect(page.locator("body")).not.toContainText("private-failure");
    await expect(run).toBeEnabled();
  }
  await run.click();
  await expect(page.getByText(/Guest returned 4/)).toBeVisible();
  await page.getByRole("tab", { name: /JSON/i }).click();
  await expect(page.locator("pre").filter({ hasText: /"return_value": 4/ })).toBeVisible();
});

test("hosted owner controls, recovery key, accessibility and session logout", async ({ page }) => {
  let active = true;
  await page.route("**/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const reply = (json: unknown) => route.fulfill({ json });
    if (path === "/v1/options") return reply({ oauth: true, mail: true, billing: true });
    if (path === "/v1/auth/logout") {
      active = false;
      return route.fulfill({ status: 204 });
    }
    if (!active) return route.fulfill({ status: 401 });
    if (path === "/v1/me")
      return reply({
        id: "owner",
        email: "owner@example.org",
        verified: true,
        active_key_id: null,
        capabilities: { live_kill: false },
      });
    if (path === "/v1/keys")
      return reply(route.request().method() === "GET" ? { keys: [] } : { api_key: "fixture-only" });
    if (path === "/v1/runs") return reply({ runs: [] });
    return route.fulfill({ status: 404 });
  });
  await page.goto("/dashboard?signed_in=1");
  await expect(page.getByText(/Verified GitHub owner/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Test checkout" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Subscriptions and invoices" })).toBeEnabled();
  await page.getByRole("button", { name: /Issue New/ }).click();
  await expect(page.getByText("fixture-only")).toBeVisible();
  for (const theme of ["light", "dark"]) {
    await page.getByLabel("Theme", { exact: true }).selectOption(theme);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 840 });
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect
        .soft(
          violations
            .filter((v) => ["critical", "serious"].includes(v.impact || ""))
            .map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])]),
        )
        .toEqual([]);
    }
  }
  await page.getByRole("button", { name: "Sign Out" }).click();
  await expect(page.getByRole("button", { name: "Sign in with GitHub" })).toBeVisible();
  await expect(page.getByText("fixture-only")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#email")).toBeVisible();
});
