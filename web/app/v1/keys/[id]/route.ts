import { endpoint } from "../../../../lib/telemetry";
import { db } from "../../../../lib/db";
import { gate, isAccount, requireAccount, text } from "../../../../lib/api";

export const runtime = "nodejs";

async function handleDELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const limited = await gate(request);
  if (limited) return limited;
  const account = await requireAccount(request);
  if (!isAccount(account)) return account;
  const { id } = await context.params;
  const sql = db();
  const [row] = await sql`SELECT bw_revoke(${account.id},${id}) AS status`;
  if (Number(row.status) === 404) return text("key not found", 404);
  if (Number(row.status) === 400) return text("cannot revoke the last API key", 400);
  return new Response(null, { status: 204 });
}

export const DELETE = endpoint(handleDELETE);
