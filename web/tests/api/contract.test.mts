import { GET as detail } from "../../app/v1/runs/[id]/route";
import { POST as kill } from "../../app/v1/runs/[id]/kill/route";
import { stripe } from "../../lib/billing";
import { POST as portal } from "../../app/v1/billing/portal/route";
import { POST as begin } from "../../app/v1/auth/github/route";
import { GET as callback } from "../../app/v1/auth/github/callback/route";
import { POST as logout } from "../../app/v1/auth/logout/route";
import { GET as mail } from "../../app/internal/mail/route";
import { POST as checkout } from "../../app/v1/billing/checkout/route";
import { POST as webhook } from "../../app/v1/billing/webhook/route";
import { DELETE as removeAccount } from "../../app/v1/me/route";
import { GET as ready } from "../../app/readyz/route";
import { admission } from "../../lib/policy";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import Parser from "@apidevtools/swagger-parser";
import { POST as demo } from "../../app/v1/demo/route";
import { POST as run } from "../../app/v1/runs/route";
import { POST as signup } from "../../app/v1/accounts/route";
import { GET as me } from "../../app/v1/me/route";
import { POST as issue } from "../../app/v1/keys/route";
import { DELETE as revoke } from "../../app/v1/keys/[id]/route";
import { createRequire } from "node:module";
const { neonConfig } = createRequire(import.meta.url)("@neondatabase/serverless");

test("OpenAPI contract", async () => {
  const spec = await Parser.validate("../docs/openapi.yaml");
  for (const key of ["/v1/me", "/v1/demo", "/v1/runs", "/readyz", "/healthz"]) assert(spec.paths?.[key]);
});
const req = (body: unknown, key = "") =>
  new Request("http://localhost/v1/", {
    method: "POST",
    body: JSON.stringify(body),
    headers: key ? { authorization: "Bearer " + key } : {},
  });
test("demo validation and real CLI scenarios", async () => {
  for (const body of [
    null,
    { scenario: 7 },
    { scenario: "secret", action: "kill" },
    { scenario: "loop", action: "unexpected" },
  ]) {
    assert.equal((await demo(req(body))).status, 400);
  }
  for (const scenario of ["clean", "secret", "network", "loop", "kill"]) {
    const r = await demo(req(scenario === "kill" ? { scenario: "loop", action: "kill" } : { scenario }));
    assert.equal(r.status, 200, scenario);
    const { report } = await r.json();
    if (scenario === "clean") assert.equal(report.return_value, 4);
    else if (scenario === "loop" || scenario === "kill")
      assert.equal(report.status.kind, scenario === "loop" ? "timed_out" : "killed");
    else assert(report.events.some((e: { decision: string }) => e.decision === "denied"));
  }
  for (let i = 9; i < 30; i++) await demo(req(null));
  assert.equal((await demo(req(null))).status, 429);
});
test("fresh schema, migration replay and hosted route lifecycle", async (t) => {
  const pg = new PGlite();
  const savedEnv = { ...process.env };
  t.after(() => {
    process.env = savedEnv;
  });
  Object.assign(process.env, { BOXWREN_OAUTH: "0", BOXWREN_MAIL: "0", BOXWREN_BILLING: "0" });

  t.after(() => pg.close());
  await pg.exec(await readFile("db/schema.sql", "utf8"));
  for (let i = 0; i < 2; i++)
    for (const name of (await readdir("db/migrations")).sort())
      await pg.exec(await readFile("db/migrations/" + name, "utf8"));
  process.env.DATABASE_URL = "postgresql://test:test@localhost/test";
  delete process.env.KEYWARDEN_URL;
  // Translate the Neon HTTP protocol to a private in-memory Postgres instance.
  type Query = { query: string; params: unknown[] };
  neonConfig.fetchFunction = async (_url: unknown, options: RequestInit) => {
    const data = JSON.parse(String(options.body));
    const queries: Query[] = data.queries ?? [data];
    const results = await pg.transaction(async (tx) =>
      Promise.all(
        queries.map(async (q) => {
          const result = await tx.query(q.query, q.params, { rowMode: "array" });
          return {
            ...result,
            rows: (result.rows as unknown[][]).map((row) =>
              row.map((x) =>
                x == null
                  ? null
                  : x instanceof Date
                    ? x.toISOString()
                    : typeof x === "object"
                      ? JSON.stringify(x)
                      : String(x),
              ),
            ),
          };
        }),
      ),
    );
    return Response.json(data.queries ? { results } : results[0]);
  };
  for (const body of [null, { email: 4 }, { email: "x@y@z" }])
    assert.equal((await signup(req(body))).status, 400);
  const response = await signup(req({ email: "test@example.org" }));
  assert.equal(response.status, 200);
  const { api_key } = await response.json();
  const who = await (await me(req({}, api_key))).json();
  assert(who.active_key_id && !who.capabilities.live_kill);
  const second = await (await issue(req({ name: "other" }, api_key))).json();
  assert(second.id);
  for (const body of [null, { entry: 1 }, { wasm_base64: "!?" }, { wait: false }, { wasm_text: "" }])
    assert.equal((await run(req(body, api_key))).status, 400);
  const result = await run(
    req({ wasm_text: '(module (func (export "run") (result i32) i32.const 4))', entry: "run" }, api_key),
  );
  const stored = await result.json();
  assert.equal(stored.report.return_value, 4);
  const params = { params: Promise.resolve({ id: stored.id }) };
  assert.deepEqual((await (await detail(req({}, api_key), params)).json()).report, stored.report);
  assert.equal((await kill(req({}, api_key))).status, 409);
  const stranger = (await (await signup(req({ email: "other@example.org" }))).json()).api_key;
  assert.equal((await detail(req({}, stranger), params)).status, 404);
  assert.equal((await revoke(req({}, stranger), { params: Promise.resolve({ id: second.id }) })).status, 404);
  assert.equal((await removeAccount(req({}, stranger))).status, 204);
  const remove = (id: string) => revoke(req({}, api_key), { params: Promise.resolve({ id }) });
  const statuses = await Promise.all([remove(second.id), remove(who.active_key_id)]);
  assert.deepEqual(statuses.map((r) => r.status).sort(), [204, 400]);
  assert.equal((await pg.query("SELECT id FROM api_keys")).rows.length, 1);

  assert.equal((await ready()).status, 200);
  const healthy = neonConfig.fetchFunction;
  neonConfig.fetchFunction = async () => {
    throw new Error("private-db-message");
  };
  assert.equal((await ready()).status, 503);
  const outage = await me(req({}, api_key));
  assert.equal(outage.status, 503);
  assert(outage.headers.get("x-request-id"));
  assert(!(await outage.text()).includes("private-db-message"));
  neonConfig.fetchFunction = healthy;
  const origin = "https://example.test";
  const request = (url: string, cookie = "", authorization = "") =>
    new Request(origin + url, {
      method: "POST",
      headers: { origin, cookie, ...(authorization ? { authorization } : {}) },
    });
  assert.equal((await begin(request("/"))).status, 404);
  assert.equal((await checkout(request("/"))).status, 404);
  assert.equal((await mail(request("/"))).status, 403);
  Object.assign(process.env, {
    BOXWREN_ORIGIN: origin,
    BOXWREN_OAUTH: "1",
    GITHUB_CLIENT_ID: "local-test",
    GITHUB_CLIENT_SECRET: "local-test",
    BOXWREN_BILLING: "1",
    STRIPE_SECRET_KEY: "sk_test_disabled",
    STRIPE_WEBHOOK_SECRET: "dummy",
    STRIPE_PRICE_ID: "price_test",
    BOXWREN_MAIL: "1",
    RESEND_API_KEY: "fake",
    MAIL_FROM: "no-reply@example.test",
    CRON_SECRET: "test-only",
  });
  const notices: string[] = [];
  let subscription = "active",
    verified = false,
    failMail = true;
  const saveFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = saveFetch;
  });
  globalThis.fetch = async (input, options) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === "https://api.stripe.com/v1/customers") return Response.json({ id: "cus_test" });
    if (url === "https://api.stripe.com/v1/checkout/sessions")
      return Response.json({ url: origin + "/checkout" });
    if (url === "https://api.stripe.com/v1/billing_portal/sessions")
      return Response.json({ url: origin + "/portal" });
    if (url.startsWith("https://api.stripe.com/v1/subscriptions?"))
      return Response.json({
        data: [{ id: "sub_test", status: subscription, items: { data: [{ price: { id: "price_test" } }] } }],
      });

    if (url.startsWith("https://github.com/login/oauth/access_token"))
      return Response.json({ access_token: "fixture", token_type: "bearer" });
    if (url.endsWith("/user/emails"))
      return Response.json([{ primary: true, verified, email: "verified@example.org" }]);
    if (url.endsWith("/user")) return Response.json({ id: 120 });
    if (url === "https://api.resend.com/emails") {
      if (failMail) return new Response(null, { status: 503 });
      notices.push(String(options?.body));
      return Response.json({});
    }
    if (url.endsWith("/slow"))
      return new Promise((_, reject) =>
        options?.signal?.addEventListener("abort", () => reject(new Error("deadline"))),
      );
    if (url.endsWith("/deny")) return new Response("private", { status: 403 });
    if (url.endsWith("/allow")) return new Response("ok");
    throw new Error("offline");
  };
  assert.equal((await callback(new Request(origin + "/v1/auth/github/callback"))).status, 403);
  async function attempt(key = "") {
    const start = await begin(request("/v1/auth/github", "", key));
    const state = new URL((await start.json()).url).searchParams.get("state");
    const cookie = start.headers.get("set-cookie")!.split(";")[0];
    return callback(
      new Request(origin + "/v1/auth/github/callback?code=stub&state=" + state, { headers: { cookie } }),
    );
  }
  assert.equal((await attempt()).status, 403);
  verified = true;
  const wrong = (await (await signup(req({ email: "mismatch@example.org" }))).json()).api_key;
  assert.equal((await attempt("Bearer " + wrong)).status, 403);
  assert.equal((await removeAccount(req({}, wrong))).status, 204);
  const flow = await begin(request("/v1/auth/github"));
  assert.equal(flow.status, 200);
  const cookie = flow.headers.get("set-cookie")!.split(";")[0];
  const state = new URL((await flow.json()).url).searchParams.get("state");
  const makeCallback = () =>
    new Request(origin + "/v1/auth/github/callback?code=stub&state=" + state, { headers: { cookie } });
  const signed = await callback(makeCallback());
  assert.equal(signed.status, 303);
  assert.equal((await callback(makeCallback())).status, 403);
  const session = signed.headers.get("set-cookie")!.split(";")[0];
  const owner = await me(new Request(origin + "/v1/me", { headers: { cookie: session } }));
  assert.equal(owner.status, 200);
  const summary = await owner.json();
  assert.equal(summary.verified, true);
  assert.deepEqual(summary.options, { oauth: true, mail: true, billing: true });
  assert.equal(
    (await issue(new Request(origin + "/v1/keys", { method: "POST", headers: { cookie: session } }))).status,
    403,
  );
  const first = await issue(
    new Request(origin + "/v1/keys", {
      method: "POST",
      headers: { cookie: session, origin },
      body: JSON.stringify({ name: "recovery" }),
    }),
  );
  assert.equal(first.status, 200);
  const credential = (await first.json()).api_key;
  const drain = () =>
    mail(new Request(origin + "/internal/mail", { headers: { authorization: "Bearer test-only" } }));
  assert.equal((await drain()).status, 200);
  assert.equal(notices.length, 0);
  assert.equal((await pg.query("SELECT id FROM notices WHERE attempts=1 AND due>now()")).rows.length, 2);
  failMail = false;
  await pg.exec("UPDATE notices SET due=now()");
  await drain();
  await drain();
  assert.equal(notices.length, 2);
  assert(!notices.join("").includes(credential));
  assert.equal((await checkout(request("/", "", "Bearer " + credential))).status, 403);
  assert.equal((await webhook(request("/"))).status, 400);
  assert.equal((await checkout(request("/", session))).status, 200);
  assert.equal((await checkout(request("/", session))).status, 409);
  assert.equal((await portal(request("/", session))).status, 200);
  const notify = async (id: string) => {
    const payload = JSON.stringify({
      id,
      livemode: false,
      type: "customer.subscription.updated",
      data: { object: { customer: "cus_test" } },
    });
    const signature = stripe().webhooks.generateTestHeaderString({ payload, secret: "dummy" });
    return webhook(
      new Request(origin + "/v1/billing/webhook", {
        method: "POST",
        headers: { "stripe-signature": signature },
        body: payload,
      }),
    );
  };
  assert.equal((await notify("evt_first")).status, 204);
  assert.equal((await notify("evt_first")).status, 204);
  assert.equal((await pg.query("SELECT * FROM billing_events")).rows.length, 1);
  assert.equal((await removeAccount(req({}, credential))).status, 409);
  subscription = "canceled";
  assert.equal((await notify("evt_cancel")).status, 204);
  assert.equal((await logout(request("/", session))).status, 204);
  assert.equal((await me(request("/", session))).status, 401);
  assert.equal((await removeAccount(req({}, credential))).status, 204);
  for (const table of ["identities", "notices", "sessions", "oauth_flows"])
    assert.equal((await pg.query("SELECT * FROM " + table)).rows.length, 0);
  for (const [action, status] of [
    ["allow", 200],
    ["deny", 403],
    ["offline", 503],
    ["slow", 503],
  ] as const) {
    process.env.KEYWARDEN_URL = origin + "/" + action;
    assert.equal(await admission("fixture", "run"), status);
  }
});
test("production function manifests include staged CLI", async () => {
  for (const route of ["v1/runs", "v1/demo", "readyz"]) {
    const manifest = JSON.parse(await readFile(".next/server/app/" + route + "/route.js.nft.json", "utf8"));
    assert(
      manifest.files.some((s: string) => s.endsWith("/bin/boxwren")),
      route,
    );
  }
});
