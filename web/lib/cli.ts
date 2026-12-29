import { spawn } from "node:child_process";
import { chmod, copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function sourceBinary() {
  if (!(
    (process.platform === "darwin" && process.arch === "arm64") ||
    (process.platform === "linux" && process.arch === "x64")
  ))
    throw new Error("unsupported platform");
  return join(process.cwd(), "bin", "boxwren");
}
async function stage() {
  const directory = await mkdtemp(join(tmpdir(), "boxwren-"));
  try {
    const destination = join(directory, "boxwren");
    await copyFile(sourceBinary(), destination);
    await chmod(destination, 0o700);
    return destination;
  } catch (error) {
    await rm(directory, { force: true, recursive: true });
    throw error;
  }
}
let staged: Promise<string> | undefined;
export function executableBinary() {
  return (staged ??= stage().catch((error) => {
    staged = undefined;
    throw error;
  }));
}

const slots = globalThis as typeof globalThis & { boxwrenChildren?: number };
export async function runBinary(
  bin: string,
  args: string[],
  timeoutMs: number,
  interrupt = false,
  signal?: AbortSignal,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  if ((slots.boxwrenChildren ?? 0) >= 4 || timeoutMs <= 0 || signal?.aborted) {
    console.warn(JSON.stringify({ event: "cli_rejected", active: slots.boxwrenChildren ?? 0 }));
    throw new Error("execution unavailable");
  }
  slots.boxwrenChildren = (slots.boxwrenChildren ?? 0) + 1;
  const start = Date.now();
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn(bin, args, {
        env: {
          NODE_ENV: process.env.NODE_ENV,
          PATH: process.env.PATH,
          ...(interrupt ? { BOXWREN_READY: "1" } : {}),
        },
      });
      let sent = false,
        failed = false;
      const stop = () => {
        failed = true;
        child.kill("SIGKILL");
      };
      const timer = setTimeout(stop, timeoutMs);
      signal?.addEventListener("abort", stop, { once: true });
      const collect = (stream: NodeJS.ReadableStream, limit: number, watch = false) => {
        let count = 0;
        const chunks: Buffer[] = [];
        stream.on("data", (chunk: Buffer) => {
          count += chunk.length;
          if (count > limit) {
            stop();
            return;
          }
          chunks.push(chunk);
          if (watch && !sent && Buffer.concat(chunks).includes("boxwren: ready")) {
            sent = true;
            child.kill("SIGINT");
          }
        });
        return () => Buffer.concat(chunks).toString("utf8");
      };
      const stdout = collect(child.stdout, 16 * 1024 * 1024);
      const stderr = collect(child.stderr, 64 * 1024, interrupt);
      child.on("error", () => {
        failed = true;
      });
      child.once("close", (code) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", stop);
        if (failed || code === null) reject(new Error("execution failed"));
        else resolve({ code, stdout: stdout(), stderr: stderr() });
      });
    });
  } catch (error) {
    console.error(JSON.stringify({ event: "cli_failure" }));
    throw error;
  } finally {
    slots.boxwrenChildren--;
    console.info(
      JSON.stringify({ event: "cli", duration_ms: Date.now() - start, active: slots.boxwrenChildren }),
    );
  }
}
