# Boxwren 0.2.6 candidate verification

Checked 2026-12-30 IST on macOS 27.3.1 arm64. The candidate is the working tree on dev based on `200231fdc2c054975a7498db60526ede09d258da`. The last local release tag is v0.2.5. These results apply to the local candidate. Production closure is blocked.

## Release decision

- **Public outage.** On 2026-12-29 at 19:57 UTC, the public site returned HTTP 402 on /, /dashboard, /healthz and /readyz. The health response included `x-vercel-error: DEPLOYMENT_DISABLED`. The Vercel domain lookup resolved to project boxwren, deployment `dpl_HR1Q4txS41tpXfCTeBTVBbvueX42`, main SHA `a120b38741b8a34952c776349d7e98b25643363f`. A READY deployment record did not establish working traffic. Provider data did not explain the restriction or establish a safe rollback target. No synthetic account was created.
- **Release artifacts and database.** The working tree has not been published, pushed, or applied to a live database. Run the protected CI matrix, confirm the release SHA, verify published assets, apply migrations and pin the verified Linux CLI digest in the build environment. The web build deliberately rejects missing deployment digests and mismatched versions.
- **Optional hosting.** Fly strict validation and read-only inventory could not authenticate. The container and preflight logic passed locally. GitHub OAuth, email and Stripe were exercised with simulated providers. All three default off. Stripe accepts test credentials only. Production delivery, live billing, actual provider settings and operational alerts have no local proof.

Follow [operations](../OPERATIONS.md) for the promotion, probe, monitoring and recovery procedures. Do not close the release until the public failure and applicable external gates have evidence.

## Executed checks

| Area | Command or entry point | Observed result |
| --- | --- | --- |
| Rust 1.100.1 | `cargo fmt --all --check`, `cargo clippy --locked --workspace --all-targets -- -D warnings`, `cargo check --locked --workspace --all-targets`, `cargo build --release --locked --workspace` | Passed |
| Workspace | `cargo test --locked --workspace --no-default-features` | 62 passed, one opt-in fuzz test run separately |
| Interpreters and CLI | `cargo test --locked -p boxwren --features interpreters --lib -- --test-threads=2`, `cargo test --locked -p boxwren-cli --test cli -- --test-threads=1` | 15 and 8 passed, including real SIGINT |
| Fuzz smoke | `cargo test --locked -p boxwren --test fuzz_smoke --release`, then `BOXWREN_FUZZ_ITERS=10000 cargo test --locked -p boxwren --test fuzz_smoke --release -- --ignored` | Passed. Corrected the old generator that repeated empty inputs starting at sample eight. This is deterministic smoke coverage. |
| Rust distribution | `cargo package --locked --allow-dirty -p boxwren` and `python3 tests/package_consumer.py` | Crate verified, extracted package passed 11 default and 15 interpreter tests. Both guest files matched the previous Git blobs byte for byte. |
| Go 1.27.5 and C | In bindings/go, `gofmt -l *.go`, `go vet ./...`, `go build ./...`, `go test -race -count=1 ./...`. Compiled and ran the standalone consumer per the CI go job. | Clean formatting, build, race tests and C consumer passed |
| Python | Maturin locked release wheels installed separately on CPython 3.12 and 3.13. Ran `python -m unittest discover -s crates/boxwren-py/tests` and `python tests/check_examples.py` | Both wheel consumers passed. Four displayed examples returned 4. |
| Dependencies | `cargo audit`, `cargo deny check`, `npm audit`, `npm audit --omit=dev` | No vulnerabilities reported after patching. RustSec loaded 1,709 advisories for 309 dependencies. Deny passed with duplicate-version and unused-license-allowlist warnings. |
| Web on Node 26.15.0 | In web, `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` | Passed, 10 unit tests. CI specifies Node 22. Build used a placeholder database URL and the checkout CLI. |
| HTTP and schema | `npm run test:api` | Four suites passed including OpenAPI parsing, CLI demos, production trace inspection and real Next route handlers. PGlite ran SQL behind an isolated Neon HTTP adapter. External providers were stubbed. |
| Browser | `npm run test:e2e`, `npm run test:e2e -- --repeat-each=2`, `npm run test:recovery` | Seven Chromium tests plus a repeat run and isolated production error-boundary tests. Axe checked serious and critical issues at 360 and 1280 px. The live operator flow used a local Axum process, with higher test limits for the interrupt fixture. Hosted owner controls used fixture responses. |
| Service resilience | `python3 tests/check_service.py` | Release server passed policy allow, deny, outage, timeout, failed inserts and terminal writes, cleanup, restart reconciliation and readiness failure checks |
| Infrastructure | `docker build -f Dockerfile.server -t boxwren-server:check .`, `bash tests/check_fly.sh`, `bash tests/restore_check.sh` | Container restart, enrollment and grant protection passed. Concurrent PostgreSQL 17 revokes produced 204 and 400. Fresh dump restore and SQLite backup retained ownership and return value 4. |
| Release guards | `actionlint`, `python3 tests/release_checks.py`, positive and stale release subjects, `git diff --check` | Passed. Stale version rejected. Five inventory fixtures covered missing, invalid and ambiguous inventory. |
| External gates | `node tests/public_smoke.mjs`, `flyctl config validate --strict`, `bash tests/check_fly.sh inventory` | Blocked as described above |

The suites overlap. Counts must not be summed into a completion percentage. No live customer data was used for test fixtures.

## Plan evidence

This index covers all IDs from [the implementation plan](IMPLEMENTATION_PLAN.md). Each row records the exercised scope and remaining external checks. Shared tests cover multiple tasks. A local pass does not certify every possible timing interleaving, failure mode or target platform.

| ID | Evidence in this checkout | Verification and limits |
| --- | --- | --- |
| BW-001 | `crates/boxwren/src/run.rs`, `crates/boxwren/src/wasi.rs`, `crates/boxwren/tests/ship_core.rs` | Guest timer starts before instantiation. Raw and WASI looping starts timed out. |
| BW-002 | `crates/boxwren/src/journal.rs`, `crates/boxwren/src/caps.rs` | Byte, count, lossy decoding and truncation tests passed. |
| BW-003 | `crates/boxwren/src/wasi_p2_fs.rs`, `tests/guests-p2/src/fs.rs`, `crates/boxwren/tests/grants.rs` | Preview 2 path handling exercised with allowed read, traversal, denied write and rename. Only host-observable calls are reported. |
| BW-004 | `crates/boxwren/src/engine.rs` | LRU collision, promotion, eviction and oversized bypass checked. Source-byte cap does not bound native code memory. |
| BW-005 | `crates/boxwren/tests/fuzz_smoke.rs`, `crates/boxwren/tests/ship_core.rs` | Exercised varying inputs, malformed component headers, separate kill and timeout outcomes, and sibling isolation. |
| BW-006 | `crates/boxwren-cli/src/main.rs`, `crates/boxwren-cli/tests/cli.rs` | Real Python and JavaScript loop interruption passed. |
| BW-007 | `crates/boxwren/src/interpreters.rs`, `crates/boxwren/src/wasi.rs` | Shared grant setup, environment redaction and foreign-handle rejection exercised. Preview 1 scripts cannot initiate sockets. |
| BW-008 | `crates/boxwren/guests/`, `tests/package_consumer.py` | Verified both interpreters from the extracted candidate crate. Registry publication outstanding. |
| BW-009 | `crates/boxwren-ffi/include/boxwren.h`, `crates/boxwren-ffi/tests/consumer.c`, `bindings/go/boxwren.go` | Eight declarations checked, native consumers passed locally. Published downloads unverified. |
| BW-010 | `crates/boxwren-py/tests/test_consumer.py` | Two Python versions exercised cancellation, a surviving sibling, schema and invalid grant handling. |
| BW-011 | `web/package.json`, `web/eslint.config.mjs`, `web/tsconfig.tests.json` | Clean install, lint, typechecks and test scripts passed. |
| BW-012 | `crates/boxwren-server/src/db.rs` | Initial rollback, serialized key revocation and restart recovery passed. |
| BW-013 | `web/db/migrations/001_key_mutations.sql`, `tests/restore_check.sh` | Independent Postgres connections retained exactly one key. |
| BW-014 | `web/lib/validation.ts`, `web/lib/hosted-command.ts`, `web/lib/run.ts` | Malformed bodies, limits, argument boundaries and module precedence covered. |
| BW-015 | `web/lib/email.ts`, `web/lib/telemetry.ts`, `web/tests/api/contract.test.mts` | Invalid input and database outage checks include redaction and request IDs. |
| BW-016 | `crates/boxwren-server/src/main.rs`, `tests/check_service.py` | Duplicate accounts, payload rejection and redacted SQLite failures exercised. |
| BW-017 | `Dockerfile.server`, `tests/check_fly.sh` | Exposed server rejected unauthenticated enrollment and host grants. |
| BW-018 | `crates/boxwren-server/src/main.rs`, `tests/check_service.py` | Worker saturation, insertion and update failure, stale row recovery and kill cleanup exercised. |
| BW-019 | `web/lib/cli.ts`, `web/lib/api.ts`, `web/db/migrations/002_rate_retention.sql` | Process capacity, output budgets, timeout, cancellation and subsequent execution passed. Retention is incremental. |
| BW-020 | `crates/boxwren-server/src/policy.rs`, `web/lib/policy.ts` | Allow, explicit deny, unavailable and delayed policy responses tested locally. |
| BW-021 | `web/app/v1/me/route.ts`, `crates/boxwren-server/src/main.rs` | Active key ID and host-specific kill capability exercised in API and browser flows. |
| BW-022 | `web/app/readyz/route.ts`, `web/lib/telemetry.ts`, `tests/check_service.py` | Database outage and static liveness exercised. External alert delivery outstanding. |
| BW-023 | `docs/openapi.yaml`, `web/tests/api/contract.test.mts`, `tests/check_service.py` | Specification parsed. Both implementations exercised against disposable data. No live Neon integration. |
| BW-024 | `web/scripts/fetch-boxwren.mjs`, `web/scripts/cli-assets.json`, `web/next.config.mjs` | Traces and rejection of untrusted inputs passed. Published 0.2.6 digest and deployed execution outstanding. |
| BW-025 | `web/app/v1/demo/route.ts`, `web/lib/demo.ts` | Real four-scenario reports, loop kill, malformed input and rate limit exercised. |
| BW-026 | `web/lib/examples.json`, `tests/check_examples.py` | Local Rust, CLI, Go and Python examples passed. |
| BW-027 | `docs/BENCHMARKS.md`, `tests/guests/clean.wat` | Repeated warm runs, 20 cold starts and eight cached container starts recorded. |
| BW-028 | `web/playwright.config.ts`, `web/tests/e2e/base.spec.ts` | Chromium desktop and narrow viewports, keyboard checks and automated accessibility scans. No physical-device or screen-reader certification. |
| BW-029 | `web/app/components/HeroSandbox.tsx` | Demo result, JSON, cancellation, 429, 503 and retry covered. |
| BW-030 | `web/app/dashboard/page.tsx`, `web/lib/dashboard-client.ts` | Invalid key rejection, replacement verification, old-key removal, reload and logout exercised. |
| BW-031 | `web/app/global-error.tsx`, `web/app/error.tsx`, `web/scripts/check-recovery.mjs` | Isolated client render failures verified keyboard retry, Home, message redaction and 404. |
| BW-032 | `tests/public_smoke.mjs`, `docs/OPERATIONS.md` | **Blocked** by disabled public deployment. Underlying provider reason unresolved. |
| BW-033 | `web/vercel.json`, `web/scripts/check-deploy-ref.mjs`, `web/lib/limits.test.ts` | Ref matrix passed. Provider overrides unverified. |
| BW-034 | `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `.github/workflows/python-wheels.yml` | Workflow lint and local guard tests passed. Hosted matrix, secrets and publishing outstanding. |
| BW-035 | `fly.toml`, `tests/check_fly.sh`, `tests/release_checks.py` | Local gates passed. **Blocked** on authenticated Fly validation and real inventory. |
| BW-036 | `tests/public_smoke.mjs`, `tests/restore_check.sh`, `docs/OPERATIONS.md` | Restore passed locally. **Blocked** on hosted synthetic journey and real promotion or rollback validation. |
| BW-037 | `web/db/migrations/003_hosted_options.sql`, `web/db/schema.sql` | Fresh schema, replay and deletion cleanup passed in disposable databases. |
| BW-038 | `web/app/v1/auth/github/callback/route.ts`, `web/lib/session.ts` | Mocked owner login, mismatched linking, missing and replayed state, unverified identity and logout tested. Provider activation outstanding. |
| BW-039 | `web/db/migrations/004_notice_events.sql`, `web/app/internal/mail/route.ts` | Verified-owner notices, failed delivery and retry tested against stubbed Resend. Actual receipt unverified. |
| BW-040 | `web/lib/billing.ts`, `web/app/v1/billing/webhook/route.ts` | Test-mode checkout, portal, duplicate prevention, signed events, cancellation and deletion gate exercised with simulated responses. |
| BW-041 | `web/app/v1/options/route.ts`, `web/app/dashboard/page.tsx` | Hosted controls, recovery key and session logout exercised with browser fixtures. External redirects unverified. |
| BW-042 | `web/app/dashboard/page.tsx`, `web/tests/e2e/base.spec.ts` | Local async execution and live cancellation reached a terminal killed report. Hosted kill returned 409. |
| BW-043 | `web/app/layout.tsx`, `web/app/components/Navbar.tsx`, `web/app/globals.css` | Dark, light, system, persistence and signed-in contrast exercised. |

## Latest release evidence

[Production readiness](PRODUCTION_READINESS.md) · [Feature matrix](FEATURE_TEST_MATRIX.md) · [Release checklist](RELEASE_CHECKLIST.md)
