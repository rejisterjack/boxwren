import { stripe } from "../../../../lib/billing";
import { db } from "../../../../lib/db";
import { billingEnabled } from "../../../../lib/session";
import { endpoint } from "../../../../lib/telemetry";
export const POST = endpoint(async (req: Request) => {
  if (!billingEnabled()) return new Response(null, { status: 404 });
  const client = stripe();
  let event;
  try {
    event = client.webhooks.constructEvent(
      await req.text(),
      req.headers.get("stripe-signature") || "",
      process.env.STRIPE_WEBHOOK_SECRET!,
    );
  } catch {
    return new Response("invalid signature", { status: 400 });
  }
  if (event.livemode) return new Response(null, { status: 400 });
  if (
    event.type !== "customer.subscription.created" &&
    event.type !== "customer.subscription.updated" &&
    event.type !== "customer.subscription.deleted"
  )
    return new Response(null, { status: 204 });
  const customer = event.data.object.customer;
  if (typeof customer !== "string") return new Response(null, { status: 400 });
  const sql = db();
  const [match] = await sql`SELECT account_id FROM identities WHERE customer_id=${customer}`;
  if (!match) return new Response(null, { status: 204 });
  // Read current provider state even for delayed notifications.
  const current = await client.subscriptions.list({ customer, status: "all", limit: 100 });
  const relevant = current.data.filter((s) =>
    s.items.data.some((i) => i.price.id === process.env.STRIPE_PRICE_ID),
  );
  const sub = relevant.find((s) => !["canceled", "incomplete_expired"].includes(s.status)) ?? relevant[0];
  if (sub)
    await sql`WITH received AS (INSERT INTO billing_events(event_id) VALUES(${event.id}) ON CONFLICT DO NOTHING RETURNING event_id)
 UPDATE identities SET subscription_id=${sub.id},subscription_status=${sub.status},checkout_until=NULL WHERE customer_id=${customer} AND EXISTS(SELECT FROM received)`;
  return new Response(null, { status: 204 });
});
