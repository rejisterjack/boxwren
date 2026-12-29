import { endpoint } from "../../../lib/telemetry";
import { randomUUID } from "node:crypto";

import { db } from "../../../lib/db";
import { gate, isAccount, requireAccount, text } from "../../../lib/api";
import { executeRun, type RunBody } from "../../../lib/run";

export const runtime = "nodejs";
export const maxDuration = 15;

async function handleGET(request: Request) {
  const limited = await gate(request);
  if (limited) return limited;
  const account = await requireAccount(request);
  if (!isAccount(account)) return account;
  const rows = await db()`
    SELECT id, status, duration_ms, fuel_used, created_at
    FROM runs
    WHERE account_id = ${account.id}
    ORDER BY created_at DESC
    LIMIT 100
  `;
  return Response.json({
    runs: rows.map((row) => ({
      id: String(row.id),
      status: String(row.status),
      duration_ms: Number(row.duration_ms),
      fuel_used: Number(row.fuel_used),
      created_at: String(row.created_at),
    })),
  });
}

async function handlePOST(request: Request) {
  const started = Date.now();
  const limited = await gate(request);
  if (limited) return limited;
  const account = await requireAccount(request);
  if (!isAccount(account)) return account;
  let body: RunBody;
  try {
    body = await request.json();
  } catch {
    return text("invalid JSON", 400);
  }
  if (!body || typeof body !== "object") return text("invalid request", 400);
  const outcome = await executeRun(body, account.id, started, request.signal);
  if (!outcome.ok) return text(outcome.message, outcome.status);
  const report = outcome.report as { duration_ms?: number; fuel_used?: number };
  const id = randomUUID();
  try {
    await db()`
    INSERT INTO runs (id, account_id, status, duration_ms, fuel_used, report_json)
    VALUES (
      ${id},
      ${account.id},
      ${outcome.status},
      ${Number(report.duration_ms ?? 0)},
      ${Number(report.fuel_used ?? 0)},
      ${JSON.stringify(outcome.report)}::jsonb
    )
  `;
  } catch (error) {
    console.error(JSON.stringify({ event: "persistence_failure", run_id: id }));
    throw error;
  }
  return Response.json({ id, status: outcome.status, report: outcome.report });
}

export const GET = endpoint(handleGET);

export const POST = endpoint(handlePOST);
