import { oauthEnabled, mailEnabled, billingEnabled } from "../../../lib/session";
import { endpoint } from "../../../lib/telemetry";
import { db } from "../../../lib/db";
import { gate, isAccount, requireAccount } from "../../../lib/api";

export const runtime = "nodejs";

async function handleGET(request: Request) {
  const limited = await gate(request);
  if (limited) return limited;
  const account = await requireAccount(request);
  if (!isAccount(account)) return account;
  const [identity] = await db()`SELECT subscription_status FROM identities WHERE account_id=${account.id}`;
  return Response.json({
    ...account,
    verified: !!identity,
    subscription: identity?.subscription_status,
    options: { oauth: oauthEnabled(), mail: mailEnabled(), billing: billingEnabled() },
  });
}

async function handleDELETE(request: Request) {
  const limited = await gate(request);
  if (limited) return limited;
  const account = await requireAccount(request);
  if (!isAccount(account)) return account;
  const sql = db();
  const [blocked] =
    await sql`SELECT account_id FROM identities WHERE account_id=${account.id} AND (checkout_until>now() OR subscription_status NOT IN ('canceled','incomplete_expired'))`;
  if (blocked)
    return new Response("Cancel subscriptions and allow open checkouts to expire before deleting", {
      status: 409,
    });
  await sql`SELECT bw_delete(${account.id})`;
  return new Response(null, { status: 204 });
}

export const GET = endpoint(handleGET);

export const DELETE = endpoint(handleDELETE);
