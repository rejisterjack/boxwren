import { db, sha256, type Account } from "./db";
export const origin = () => process.env.BOXWREN_ORIGIN || "";
export const oauthEnabled = () =>
  Boolean(
    process.env.BOXWREN_OAUTH === "1" &&
    URL.canParse(origin()) &&
    new URL(origin()).protocol === "https:" &&
    new URL(origin()).origin === origin() &&
    process.env.GITHUB_CLIENT_ID &&
    process.env.GITHUB_CLIENT_SECRET,
  );
export const mailEnabled = () =>
  Boolean(
    process.env.BOXWREN_MAIL === "1" &&
    process.env.RESEND_API_KEY &&
    process.env.MAIL_FROM &&
    process.env.CRON_SECRET,
  );
export const billingEnabled = () =>
  Boolean(
    process.env.BOXWREN_BILLING === "1" &&
    oauthEnabled() &&
    process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_") &&
    process.env.STRIPE_PRICE_ID &&
    process.env.STRIPE_WEBHOOK_SECRET,
  );
export function cookie(req: Request, name: string) {
  return (
    req.headers
      .get("cookie")
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(name + "="))
      ?.slice(name.length + 1) || ""
  );
}
export const sessionName = "__Host-bw";
export const flowName = "__Host-bw-flow";
export const setCookie = (name: string, value: string, seconds: number) =>
  name + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" + seconds;
export function sameSite(req: Request) {
  return req.headers.get("origin") === origin() && !!origin();
}
export async function ownerSession(req: Request): Promise<Account | Response> {
  if (!oauthEnabled() || !cookie(req, sessionName))
    return new Response("authentication required", { status: 401 });
  if (req.method !== "GET" && !sameSite(req)) return new Response("invalid origin", { status: 403 });
  const [owner] =
    await db()`SELECT a.id,a.email FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.digest=${sha256(cookie(req, sessionName))} AND s.expires>now()`;
  if (!owner) return new Response("session expired", { status: 401 });
  return {
    id: String(owner.id),
    email: String(owner.email),
    active_key_id: null,
    capabilities: { live_kill: false },
  };
}
