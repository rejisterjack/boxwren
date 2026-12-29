import { oauthEnabled, mailEnabled, billingEnabled } from "../../../lib/session";
export const dynamic = "force-dynamic";
export async function GET() {
  return Response.json({ oauth: oauthEnabled(), mail: mailEnabled(), billing: billingEnabled() });
}
