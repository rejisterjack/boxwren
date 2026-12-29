import { mkdir, readFile, rename, writeFile, rm } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const manifest = JSON.parse(await readFile(new URL("./cli-assets.json", import.meta.url), "utf8"));
const version = process.env.BOXWREN_CLI_VERSION || manifest.version;
const target = process.platform + "-" + process.arch;
const asset = manifest.targets[target];
if (!asset || version !== manifest.version)
  throw new Error("Unverified Boxwren version or target: " + version + " " + target);
const bin = join(import.meta.dirname, "../bin");
await mkdir(bin, { recursive: true });
const destination = join(bin, "boxwren");
const digest = process.env.BOXWREN_CLI_SHA256;
let buffer;
if (process.env.VERCEL || digest) {
  if (!digest || !/^[a-f0-9]{64}$/.test(digest))
    throw new Error("Set BOXWREN_CLI_SHA256 to the verified release digest before deployment");
  const valid = (buf) => createHash("sha256").update(buf).digest("hex") === digest;
  if (valid(await readFile(destination).catch(() => Buffer.alloc(0)))) process.exit(0);
  const response = await fetch(
    "https://github.com/rejisterjack/boxwren/releases/download/" + version + "/" + asset,
    { signal: AbortSignal.timeout(60000) },
  );
  if (!response.ok) throw new Error("CLI download failed: " + response.status);
  buffer = Buffer.from(await response.arrayBuffer());
  if (!valid(buffer)) throw new Error("CLI digest mismatch");
} else {
  // Exercise the code from this checkout before the next release exists.
  const cwd = join(import.meta.dirname, "../..");
  const events = execFileSync(
    "cargo",
    ["build", "--locked", "--release", "-p", "boxwren-cli", "--message-format=json"],
    { cwd, encoding: "utf8", maxBuffer: 16777216 },
  )
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const built = events.find((e) => e.executable && e.target.name === "boxwren");
  if (!built) throw new Error("CLI build did not return an executable");
  buffer = await readFile(built.executable);
}
const tmp = destination + "." + randomUUID();
try {
  await writeFile(tmp, buffer, { mode: 0o755, flag: "wx" });
  await rename(tmp, destination);
} finally {
  await rm(tmp, { force: true });
}
