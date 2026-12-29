// The injected failures exist only in this disposable production build.
import { chromium, expect } from "@playwright/test";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const fixture = await mkdtemp(resolve(".recovery-"));
const app = join(fixture, "app");
const next = resolve("node_modules/next/dist/bin/next");
const base = "http://127.0.0.1:3196";
const opts = {
  cwd: fixture,
  stdio: "inherit",
  env: { PATH: process.env.PATH, NEXT_TELEMETRY_DISABLED: "1" },
};
let server, browser;
try {
  await mkdir(app);
  for (const name of ["error.tsx", "global-error.tsx", "not-found.tsx"])
    await copyFile("app/" + name, join(app, name));
  await writeFile(join(fixture, "package.json"), '{"private":true}');
  await writeFile(
    join(app, "probe.jsx"),
    `"use client";
    import { useState } from "react";
    export default function Probe({label}) {
      const [failed,setFailed] = useState(false);
      if(failed) throw new Error("private-fixture-message");
      return <button onClick={() => setFailed(true)}>{label}</button>;
    }`,
  );
  await writeFile(
    join(app, "layout.jsx"),
    `import Probe from "./probe";
    export default function Layout({children}) {return <html lang="en"><body><Probe label="Root failure"/>{children}</body></html>}`,
  );
  await writeFile(
    join(app, "page.jsx"),
    `import Probe from "./probe";
    export default function Page(){return <Probe label="Route failure"/>}`,
  );
  execFileSync(process.execPath, [next, "build"], opts);
  server = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", "3196"], opts);
  await expect
    .poll(
      async () =>
        server.exitCode === null &&
        (await fetch(base)
          .then((r) => r.ok)
          .catch(() => false)),
    )
    .toBe(true);
  browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [name, heading] of [
    ["Route failure", "Something went wrong"],
    ["Root failure", "Could not load this page"],
  ]) {
    await page.goto(base);
    const trigger = page.getByRole("button", { name });
    await trigger.click();
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("private-fixture-message");
    const retry = page.getByRole("button", { name: "Try again" });
    await retry.focus();
    await expect(retry).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(trigger).toBeVisible();
    await trigger.click();
    await page.getByText("Home", { exact: true }).click();
    await expect(trigger).toBeVisible();
  }
  expect((await page.goto(base + "/absent")).status()).toBe(404);
  console.log("Root and segment retry, home, redaction and 404 passed");
} finally {
  await browser?.close();
  if (server?.exitCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await Promise.race([exited, delay(3000, undefined, { ref: false })]);
    if (server.exitCode === null && !server.signalCode) server.kill("SIGKILL");
  }
  await rm(fixture, { recursive: true, force: true });
}
