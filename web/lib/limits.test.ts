import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { hostedCommand } from "./hosted-command";
import { runBinary } from "./cli";
import { validRun, keyName } from "./validation";
import { validEmail } from "./email";
test("reject malformed runs before preflight", () => {
  for (const bad of [null, [], { entry: 3 }, { args: null }, { wait: false }, { fuel: "100" }])
    assert.equal(validRun(bad), false);
  const result = hostedCommand("wat", { fuel: 0.9, memory_bytes: 0.1, wall_ms: 0.3 });
  assert(result.ok);
  assert(
    result.args.includes("1000000000") && result.args.includes("33554432") && result.args.includes("2000ms"),
  );
  for (const args of [["a\0b"], Array(65).fill("")]) assert(!hostedCommand("wat", { args }).ok);
  assert(hostedCommand("wat", { args: Array(64).fill("") }).ok);
  assert.equal(keyName("ü".repeat(41)), "");
  assert(!validEmail("a@b@c"));
  assert(!validEmail("ü".repeat(160) + "@a"));
});
test("process budgets and cancellation", async () => {
  for (const script of [
    "setInterval(()=>{},1000)",
    "process.stderr.write('a'.repeat(65537))",
    "process.stdout.write('a'.repeat(17*1024*1024))",
  ])
    await assert.rejects(runBinary(process.execPath, ["-e", script], 500));
  const ctrl = new AbortController();
  const calls = Array.from({ length: 4 }, () =>
    runBinary(process.execPath, ["-e", "setInterval(()=>{},1000)"], 2500, false, ctrl.signal),
  );
  await assert.rejects(runBinary(process.execPath, [], 1));
  ctrl.abort();
  await Promise.allSettled(calls);
  assert.equal((await runBinary(process.execPath, ["-e", "console.log(4)"], 3000)).stdout.trim(), "4");
});
test("deployment filter", () => {
  for (const ref of ["main", "", "feature", "refs/tags/main", undefined]) {
    const env = {
      ...process.env,
      VERCEL_GIT_COMMIT_REF: ref,
      GITHUB_REF: undefined,
      VERCEL_GIT_PULL_REQUEST_ID: undefined,
    };
    assert.equal(
      spawnSync(process.execPath, ["scripts/check-deploy-ref.mjs"], { env }).status,
      ref === "main" ? 1 : 0,
    );
  }
});
test("reject PR and conflicting deployment metadata even for main", () => {
  for (const flags of [{ GITHUB_REF: "refs/tags/main" }, { VERCEL_GIT_PULL_REQUEST_ID: "3" }]) {
    const env = { ...process.env, VERCEL_GIT_COMMIT_REF: "main", ...flags };
    assert.equal(spawnSync(process.execPath, ["scripts/check-deploy-ref.mjs"], { env }).status, 0);
  }
});
test("untrusted versions and missing deploy digests are rejected", () => {
  for (const version of ["v0.2.5", "v0.2.6"]) {
    const r = spawnSync(process.execPath, ["scripts/fetch-boxwren.mjs"], {
      env: { ...process.env, VERCEL: "1", BOXWREN_CLI_VERSION: version, BOXWREN_CLI_SHA256: "" },
      encoding: "utf8",
    });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /Unverified|BOXWREN_CLI_SHA256/);
  }
});
