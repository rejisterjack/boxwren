# Hosted Boxwren

The public site at [boxwren.rejisterjack.com](https://boxwren.rejisterjack.com) is a Next.js app. Its `/v1` routes are the hosted API, and the dashboard at `/dashboard` calls those routes on the same origin. Neon Postgres stores accounts, API-key hashes, rate-limit counters, and run reports. Each run spawns the published `boxwren` CLI inside the request.

That host is still software fault isolation, not a virtual machine. A Vercel function cannot share a live kill handle with another request. `wait: false` returns 400, and `POST /v1/runs/{id}/kill` returns 409. Both tell the caller to use the local `boxwren-server` for a live kill.

Filesystem, network, and environment grants are ignored on the public API. Fuel, memory, and wall time are clamped to the library defaults (2 seconds). Optional `KEYWARDEN_URL` admits a run before the guest starts. `DATABASE_URL` is the pooled Neon connection string and stays server-only.

OpenAPI: [`openapi.yaml`](openapi.yaml).

## Database

Apply [`web/db/schema.sql`](../web/db/schema.sql) once to the Neon database in `DATABASE_URL`. For existing databases back up first and run the numbered files in `web/db/migrations/` in order with `psql -1 -v ON_ERROR_STOP=1`. They add tables, functions, indexes and triggers. Apply the schema before deploying the new routes. `boxwren-server` creates its own SQLite tables on startup and does not use this file.

```bash
psql "$DATABASE_URL" -1 -v ON_ERROR_STOP=1 -f web/db/schema.sql
```

## Run locally with a live kill

`boxwren-server` is the long-lived process. Its kill map is in memory, so it stays on one machine.

```bash
cargo run -p boxwren-server -- --listen 127.0.0.1:8787 --db /tmp/boxwren.sqlite
```

Create an account and run a module:

```bash
curl -s http://127.0.0.1:8787/v1/accounts -H 'content-type: application/json' \
  -d '{"email":"you@example.com"}'
# -> { "id", "email", "api_key" }

curl -s http://127.0.0.1:8787/v1/runs \
  -H "authorization: Bearer $API_KEY" \
  -H 'content-type: application/json' \
  -d '{"wasm_text":"(module (func (export \"run\") (result i32) i32.const 4))","entry":"run"}'
```

To kill a live run from another request, start with `"wait": false`, then
`POST /v1/runs/{id}/kill` while status is `running`. Point a separate dashboard
at this process with `NEXT_PUBLIC_BOXWREN_API_URL`. Leave that variable empty
on the public site so the browser calls same-origin `/v1`.

## CORS and rate limits

The public Next.js routes are same-origin, so they do not use CORS. They allow 60 `/v1` requests per minute, keyed by API key or client IP, and store the counter in Neon. `/healthz` is not rate-limited.

`boxwren-server` has its own limits:

| Env / flag | Default | Meaning |
| --- | --- | --- |
| `BOXWREN_CORS_ORIGINS` / `--cors-origins` | `http://127.0.0.1:3000`, `http://localhost:3000`, `https://boxwren.rejisterjack.com` | Comma-separated browser origin allowlist |
| `BOXWREN_RATE_LIMIT` / `--rate-limit` | `60` | Max `/v1` requests per client key per window |
| `BOXWREN_RATE_WINDOW_SECS` / `--rate-window-secs` | `60` | Rate-limit window length |

On `boxwren-server`, `/v1` keys on the `Authorization` header when present, otherwise a shared `anon` bucket.

## Self-host the long-lived process

Build `Dockerfile.server` and run it on one machine that can execute native Wasmtime. SQLite is the file at `BOXWREN_DB` (default `boxwren-server.sqlite`). Put that file on a persistent disk. The kill map is in memory, so the process does not scale out.

The process binds `$PORT` when that variable is a non-zero port, otherwise `BOXWREN_LISTEN` (default `127.0.0.1:8787`). Do not declare a Docker `VOLUME`; the host mounts the data directory. The default CORS allowlist includes localhost and `https://boxwren.rejisterjack.com`. Set `BOXWREN_CORS_ORIGINS` when another browser origin should be allowed.

`fly.toml` is one such host: one machine, autostop off, volume at `/data`, listen `0.0.0.0:8787`. The public site does not use it.

Optional: set `KEYWARDEN_URL` so each run is admitted by Keywarden before the guest starts. Boxwren still does not enforce Keywarden policy inside WASI imports.

## Residual risks

Same as [`THREAT_MODEL.md`](THREAT_MODEL.md), plus multi-tenant concerns:
Wasmtime or Boxwren bugs, Spectre-class leaks, and broad grants issued by an
account on the local server. The public API does not accept those grants.
Hosted mode does not claim cloud-hypervisor isolation.

## Access and recovery

On loopback the operator is trusted to grant host capabilities. On any other effective bind address, including a public PORT override, signup requires the X-Boxwren-Enrollment header to match the server-only BOXWREN_ENROLLMENT_TOKEN. Leave it unset to disable signup. The exposed server refuses directory, network and environment requests and caps guest limits at library defaults. Never include the enrollment value in browser code. Use TLS and restrict network access to operators.

Bearer keys have account-wide access until revoked. Keep a second key, verify its account ID, switch to it and revoke the old key. The two databases serialize key changes and retain the last key. The dashboard uses active_key_id to prevent accidental self-revocation. For a linked hosted account, sign in through GitHub and issue a replacement under the owner session. An unlinked account has no automatic recovery. Self-host operators must verify ownership independently before administrative recovery.

## Optional hosted features

All switches default off. Configure an exact HTTPS origin without a trailing slash and keep credentials server-side. The public options route reports availability only. A bearer credential takes precedence over a session. Initiating a link requires the current key and a same-origin request. The verified primary GitHub email must match the account. No automatic linking occurs by email alone. New GitHub owners create the first API key with the dashboard issue action. Sign-out revokes the browser session. Sessions expire after 24 hours.

| Switch | Required settings | Validation before activation |
| --- | --- | --- |
| BOXWREN_OAUTH=1 | BOXWREN_ORIGIN, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET | Register the exact origin plus /v1/auth/github/callback. Test new, linked and revoked sessions on a disposable account. |
| BOXWREN_MAIL=1 | MAIL_FROM, RESEND_API_KEY, CRON_SECRET | Verify the sending domain. The protected daily drain at /internal/mail sends up to five pending notices and stops retrying a notice after five attempts. Inspect pending notices before enabling because identity and key changes queue events for verified owners even while delivery is disabled. |
| BOXWREN_BILLING=1 | OAuth, STRIPE_SECRET_KEY starting with sk_test_, STRIPE_PRICE_ID, STRIPE_WEBHOOK_SECRET | Use a test recurring monthly price and a test portal. Subscribe the webhook to customer.subscription.created, updated and deleted events. Checkout locks last up to 35 minutes. No paid resource tier or live payment mode is enabled. |

The hosted runner uses a process-local limit of four CLI children with a 16 MiB stdout budget and 64 KiB stderr budget. The HTTP host reserves time for policy and persistence. A configured Keywarden URL has a one-second timeout. Explicit denials return 403 and unavailable policy returns 503. Both happen before guest execution.
