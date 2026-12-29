import * as oauth from "oauth4webapi";
import { randomBytes, randomUUID } from "node:crypto";
import { db, sha256 } from "../../../../../lib/db";
import { endpoint } from "../../../../../lib/telemetry";
import { oauthEnabled, origin, cookie, setCookie, sessionName, flowName } from "../../../../../lib/session";
import { validEmail } from "../../../../../lib/email";
const provider = {
  issuer: "https://github.com",
  token_endpoint: "https://github.com/login/oauth/access_token",
};
const denied = () =>
  new Response("Unable to sign in. Use your existing key to link an account.", { status: 403 });
export const GET = endpoint(async (request: Request) => {
  if (!oauthEnabled()) return new Response(null, { status: 404 });
  const url = new URL(request.url),
    [state, verifier] = cookie(request, flowName).split(".");
  if (
    url.origin !== origin() ||
    !state ||
    !verifier ||
    url.searchParams.get("state") !== state ||
    !url.searchParams.get("code")
  )
    return denied();
  const sql = db();
  const [flow] =
    await sql`DELETE FROM oauth_flows WHERE state_hash=${sha256(state)} AND verifier_hash=${sha256(verifier)} AND expires>now() RETURNING owner_id`;
  if (!flow) return denied();
  const client = { client_id: process.env.GITHUB_CLIENT_ID! };
  const params = oauth.validateAuthResponse(provider, client, url, state);
  const response = await oauth.authorizationCodeGrantRequest(
    provider,
    client,
    oauth.ClientSecretPost(process.env.GITHUB_CLIENT_SECRET!),
    params,
    origin() + url.pathname,
    verifier,
    { signal: AbortSignal.timeout(4000) },
  );
  const token = await oauth.processAuthorizationCodeResponse(provider, client, response);
  async function github(path: string) {
    const result = await fetch("https://api.github.com/user" + path, {
      headers: { Authorization: "Bearer " + token.access_token, "User-Agent": "boxwren" },
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    if (!result.ok) throw new Error("identity unavailable");
    return result.json();
  }
  const [profile, emails] = await Promise.all([github(""), github("/emails")]);
  const email = emails
    .find((e: { primary: boolean; verified: boolean }) => e.primary && e.verified)
    ?.email?.toLowerCase();
  if (!Number.isSafeInteger(profile.id) || !email || !validEmail(email)) return denied();
  const subject = String(profile.id);
  const [previous] = await sql`SELECT account_id FROM identities WHERE github_id=${subject}`;
  const owner = String(previous?.account_id ?? flow.owner_id ?? randomUUID());
  const raw = randomBytes(32).toString("hex");
  const queries = [];
  if (flow.owner_id) {
    const [match] = await sql`SELECT id FROM accounts WHERE id=${owner} AND email=${email}`;
    if (!match || flow.owner_id !== owner) return denied();
  } else if (!previous) {
    const [existing] = await sql`SELECT id FROM accounts WHERE email=${email}`;
    if (existing) return denied();
    queries.push(sql`INSERT INTO accounts(id,email) VALUES(${owner},${email})`);
  }
  if (!previous)
    queries.push(
      sql`INSERT INTO identities(account_id,github_id,verified_email) VALUES(${owner},${subject},${email})`,
    );
  else queries.push(sql`UPDATE identities SET verified_email=${email} WHERE account_id=${owner}`);
  queries.push(sql`INSERT INTO sessions(digest,account_id) VALUES(${sha256(raw)},${owner})`);
  await sql.transaction(queries);
  const result = new Response(null, {
    status: 303,
    headers: { location: origin() + "/dashboard?signed_in=1" },
  });
  result.headers.append("set-cookie", setCookie(sessionName, raw, 86400));
  result.headers.append("set-cookie", setCookie(flowName, "", 0));
  return result;
});
