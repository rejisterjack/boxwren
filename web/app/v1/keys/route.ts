import { endpoint } from "../../../lib/telemetry";
import { keyName } from "../../../lib/validation";
import { db, newSecret, type ApiKey } from "../../../lib/db";
import { gate, isAccount, requireAccount, text } from "../../../lib/api";

export const runtime = "nodejs";

async function handleGET(request: Request) {
  const limited = await gate(request);
  if (limited) return limited;
  const account = await requireAccount(request);
  if (!isAccount(account)) return account;
  const rows = await db()`
    SELECT id, name, prefix, created_at
    FROM api_keys
    WHERE account_id = ${account.id}
    ORDER BY created_at DESC
  `;
  const keys: ApiKey[] = rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    prefix: String(row.prefix),
    created_at: String(row.created_at),
  }));
  return Response.json({ keys });
}

async function handlePOST(request: Request) {
  const limited = await gate(request);
  if (limited) return limited;
  const account = await requireAccount(request);
  if (!isAccount(account)) return account;
  let body: { name?: string };
  try {
    body = await request.json();
  } catch {
    return text("invalid JSON", 400);
  }
  const name = keyName(body?.name);
  if (!name || name.length > 80) return text("invalid key name", 400);
  const key = newSecret();
  const rows =
    await db()`SELECT bw_issue(${account.id},${key.id},${name},${key.prefix},${key.hash})::text AS created_at`;
  if (!rows[0]?.created_at) return text("account not found", 404);
  return Response.json({
    id: key.id,
    name,
    api_key: key.raw,
    created_at: String(rows[0]?.created_at ?? ""),
  });
}

export const GET = endpoint(handleGET);

export const POST = endpoint(handlePOST);
