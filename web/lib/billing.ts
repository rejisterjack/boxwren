import Stripe from "stripe";
import { db } from "./db";
import { billingEnabled, origin, ownerSession } from "./session";
export const stripe = () =>
  new Stripe(process.env.STRIPE_SECRET_KEY!, {
    httpClient: Stripe.createFetchHttpClient(),
    timeout: 5000,
    maxNetworkRetries: 1,
  });
export async function billing(req: Request, kind: "checkout" | "portal" | "status") {
  if (!billingEnabled()) return new Response(null, { status: 404 });
  if (req.headers.has("authorization")) return new Response("Sign in with GitHub first", { status: 403 });
  const owner = await ownerSession(req);
  if (owner instanceof Response) return owner;
  const sql = db();
  const [row] =
    await sql`SELECT customer_id,subscription_status FROM identities WHERE account_id=${owner.id}`;
  if (!row) return new Response(null, { status: 403 });
  if (kind === "status") return Response.json({ status: row.subscription_status ?? "free" });
  const client = stripe();
  const destination = origin() + "/dashboard";
  if (kind === "portal") {
    if (!row.customer_id) return new Response("No billing profile", { status: 409 });
    const portal = await client.billingPortal.sessions.create({
      customer: String(row.customer_id),
      return_url: destination,
    });
    return Response.json({ url: portal.url });
  }
  const [lock] =
    await sql`UPDATE identities SET checkout_until=now()+interval '35 minutes' WHERE account_id=${owner.id} AND (checkout_until IS NULL OR checkout_until<=now()) AND (subscription_status IS NULL OR subscription_status IN ('canceled','incomplete_expired')) RETURNING account_id`;
  if (!lock) return new Response("Existing checkout or subscription", { status: 409 });
  const customer = row.customer_id
    ? String(row.customer_id)
    : (
        await client.customers.create(
          { metadata: { account_id: owner.id } },
          { idempotencyKey: "boxwren-" + owner.id },
        )
      ).id;
  await sql`UPDATE identities SET customer_id=${customer} WHERE account_id=${owner.id}`;
  const checkout = await client.checkout.sessions.create({
    mode: "subscription",
    customer,
    line_items: [{ price: process.env.STRIPE_PRICE_ID!, quantity: 1 }],
    success_url: destination,
    cancel_url: destination,
    expires_at: Math.floor(Date.now() / 1000) + 1860,
  });
  return Response.json({ url: checkout.url });
}
