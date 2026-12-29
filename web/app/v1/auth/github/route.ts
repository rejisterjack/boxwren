import * as oauth from "oauth4webapi";
import { db, sha256 } from "../../../../lib/db";
import { endpoint } from "../../../../lib/telemetry";
import { gate, requireAccount } from "../../../../lib/api";
import { oauthEnabled, origin, sameSite, setCookie, flowName } from "../../../../lib/session";

export const POST = endpoint(async (request: Request) => {
  if (!oauthEnabled()) return new Response(null, { status: 404 });
  if (!sameSite(request)) return new Response(null, { status: 403 });
  const limited = await gate(request);
  if (limited) return limited;
  const account = request.headers.has("authorization") ? await requireAccount(request) : null;
  if (account instanceof Response) return account;
  const state = oauth.generateRandomState(),
    verifier = oauth.generateRandomCodeVerifier();
  const url = new URL("https://github.com/login/oauth/authorize");
  url.search = new URLSearchParams({
    state,
    scope: "read:user user:email",
    client_id: process.env.GITHUB_CLIENT_ID!,
    redirect_uri: origin() + "/v1/auth/github/callback",
    code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
  }).toString();
  const sql = db();
  await sql.transaction([
    sql`DELETE FROM oauth_flows WHERE expires<=now()`,
    sql`DELETE FROM sessions WHERE expires<=now()`,
    sql`INSERT INTO oauth_flows(state_hash,verifier_hash,owner_id) VALUES(${sha256(state)},${sha256(verifier)},${account?.id ?? null})`,
  ]);
  return Response.json(
    { url: url.href },
    { headers: { "set-cookie": setCookie(flowName, state + "." + verifier, 600) } },
  );
});
