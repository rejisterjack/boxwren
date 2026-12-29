import { db } from "../../lib/db";
import { executableBinary } from "../../lib/cli";
import { access, constants } from "node:fs/promises";
export const dynamic = "force-dynamic";
export async function GET() {
  const signal = AbortSignal.timeout(1000);
  try {
    await Promise.race([
      Promise.all([
        db().query("SELECT 1", [], { fetchOptions: { signal } }),
        executableBinary().then((p) => access(p, constants.X_OK)),
      ]),
      new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(new Error("deadline")), { once: true }),
      ),
    ]);
    return new Response("ok");
  } catch {
    return new Response("unavailable", { status: 503 });
  }
}
