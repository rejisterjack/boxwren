# Boxwren implementation plan

**43 tasks** cover 7 broken, 10 partial and 5 pending features plus 10 inferred gaps. **36 tasks** lead to release verification in BW-036. **7 deferred tasks** remain optional. Public outage triage can start immediately alongside the runtime and database fixes.

Baseline commit `200231fdc2c054975a7498db60526ede09d258da` · [Task JSON](implementation-plan.json) · [Audit](PROJECT_STATUS_REPORT.md) · [Master order](#master-ordered-task-list) · [Parallel work](#parallelizable-tracks) · [Assumptions](#assumptions-spot-check-corrections-and-risks)

## Summary

### Tasks by phase

| Phase | Tasks | S | M | L | Range |
| --- | --- | --- | --- | --- | --- |
| Phase 1 · Runtime | 5 | 0 | 4 | 1 | BW-001 – BW-005 |
| Phase 2 · CLI and SDKs | 5 | 0 | 4 | 1 | BW-006 – BW-010 |
| Phase 3 · HTTP services | 13 | 0 | 11 | 2 | BW-011 – BW-023 |
| Phase 4 · Web experience | 8 | 3 | 4 | 1 | BW-024 – BW-031 |
| Final phase · Delivery | 5 | 0 | 4 | 1 | BW-032 – BW-036 |
| Deferred · Unscheduled | 7 | 0 | 3 | 4 | BW-037 – BW-043 |
| **Total** | 43 | 3 | 30 | 10 | BW-001 – BW-043 |

S is up to one engineering day, M is two to four days and L is five to eight days. These estimates include task-specific tests and review. Provider wait time and approval delays are excluded.

### Tasks by primary app or owner

| App or owner | Scope | Tasks | S | M | L |
| --- | --- | --- | --- | --- | --- |
| `boxwren` | Engine, WASI, interpreters and crate | 7 | 0 | 5 | 2 |
| `boxwren-cli` | CLI dispatch and signals | 1 | 0 | 1 | 0 |
| `boxwren-ffi` | C ABI and Go bindings | 1 | 0 | 1 | 0 |
| `boxwren-py` | Python extension and wheels | 1 | 0 | 1 | 0 |
| `web` | Next UI, tooling, guides and production packaging | 11 | 3 | 7 | 1 |
| `boxwren-server` | Axum and SQLite | 4 | 0 | 2 | 2 |
| `web-api` | Next routes, CLI supervisor and Neon | 9 | 0 | 5 | 4 |
| `services` | Shared HTTP behavior on both hosts | 4 | 0 | 4 | 0 |
| `operations` | Hosting, recovery and monitoring | 3 | 0 | 3 | 0 |
| `delivery` | Build and release controls | 2 | 0 | 1 | 1 |

Each task has one accountable owner. The following counts show distinct tasks touching each area, so a task that spans packages appears more than once.

**boxwren** 8 · **Docs** 20 · **Guest fixtures** 3 · **boxwren-cli** 2 · **Guest assets** 2 · **Integration checks** 5 · **boxwren-ffi** 1 · **Go** 2 · **boxwren-py** 2 · **Web** 18 · **Next API** 16 · **boxwren-server** 7 · **Neon** 4 · **Delivery** 2

### Audit coverage

Each ID maps to its feature in the [audit inventory](project-status.json). The evidence column gives starting points for review. Inferred findings use the exact row labels from the Markdown audit.

| Feature | Audit status | Evidence | Tasks |
| --- | --- | --- | --- |
| SANDBOX-01 — Default filesystem denial and named path journal | 🔄 Partial | `crates/boxwren/src/caps.rs:7-13`<br>`crates/boxwren/src/wasi.rs:271-282` | [BW-002](#bw-002), [BW-003](#bw-003), [BW-005](#bw-005) |
| TIME-01 — Whole guest wall-time guarantee | 🔄 Partial | `crates/boxwren/src/run.rs:154-166`<br>`crates/boxwren/src/run.rs:187-188` | [BW-001](#bw-001), [BW-005](#bw-005) |
| CLI-04 — Feature-gated run-py and run-js under WASI | 🔄 Partial | `crates/boxwren-cli/Cargo.toml:16-18`<br>`crates/boxwren-cli/src/main.rs:165-209` | [BW-007](#bw-007) |
| SIG-01 — Ctrl-C interrupts both script commands | 🛑 Broken | `crates/boxwren-cli/src/main.rs:195-207`<br>`crates/boxwren/src/interpreters.rs:40` | [BW-006](#bw-006) |
| AUTH-06 — Revoke an owned key while preserving the last key | 🛑 Broken | `web/app/v1/keys/[id]/route.ts:14-28`<br>`crates/boxwren-server/src/main.rs:298-315` | [BW-012](#bw-012), [BW-013](#bw-013) |
| SEC-03 — Hosted resource clamping, input limits and guest argument separation | 🛑 Broken | `web/lib/hosted-command.ts:1-7`<br>`web/lib/hosted-command.ts:23-61` | [BW-014](#bw-014) |
| GAP-03 — OpenAPI parity across both services | 🔄 Partial | `docs/openapi.yaml:8-13`<br>`docs/openapi.yaml:131-156` | [BW-023](#bw-023) |
| WEB-02 — Production CLI download, tracing and runtime staging | 🔄 Partial | `web/package.json:5-10`<br>`web/scripts/fetch-boxwren.mjs:8-28` | [BW-024](#bw-024) |
| API-03 — Public demo with secret, loop, network, clean and SIGINT variants | 🛑 Broken | `web/app/v1/demo/route.ts:10-30`<br>`web/lib/demo.ts:10-66` | [BW-025](#bw-025) |
| UI-02 — Interactive hero scenarios, report, JSON, failure state and kill example | 🔄 Partial | `web/app/components/HeroSandbox.tsx:18-80`<br>`web/app/components/HeroSandbox.tsx:131-154` | [BW-029](#bw-029) |
| GUIDE-01 — Copyable Python, framework, Rust, CLI and Go getting-started examples | 🛑 Broken | `web/app/components/InstallTabs.tsx:24-108`<br>`crates/boxwren-py/src/lib.rs:46-57` | [BW-026](#bw-026) |
| GUIDE-02 — Reproducible web benchmark instructions | 🛑 Broken | `web/app/components/BenchmarkChart.tsx:49-59`<br>`web/app/components/BenchmarkChart.tsx:131-142` | [BW-027](#bw-027) |
| UI-04 — Dashboard signup, paste and restore key, issue and copy, WAT run, history and JSON | 🔄 Partial | `web/app/dashboard/page.tsx:16`<br>`web/app/dashboard/page.tsx:53-121` | [BW-030](#bw-030) |
| GAP-02 — Branded render error recovery and global failure coverage | 🔄 Partial | `web/app/error.tsx:6-31`<br>`web/app/layout.tsx:65-108` | [BW-031](#bw-031) |
| DEVOPS-04 — Fly HTTPS, persistent volume, always-on server and health monitoring | 🔄 Partial | `fly.toml:4-23`<br>`Dockerfile.server:11-15` | [BW-035](#bw-035) |
| DEPLOY-01 — Main-only web deployment filter | 🔄 Partial | `web/vercel.json:1-4`<br>`web/package.json:5-8` | [BW-033](#bw-033) |
| LIVE-01 — Public site, dashboard and hosted liveness available | 🛑 Broken | `web/app/healthz/route.ts:1-5`<br>`web/app/page.tsx:9-16` | [BW-032](#bw-032), [BW-036](#bw-036) |
| DEF-01 — Light theme | ⏳ Pending | `web/app/layout.tsx:7-10`<br>`web/app/globals.css:4-12` | [BW-043](#bw-043) |
| DEF-02 — Password or OAuth login | ⏳ Pending | `web/app/privacy/page.tsx:22-25`<br>`web/lib/api.ts:27-39` | [BW-037](#bw-037), [BW-038](#bw-038), [BW-041](#bw-041) |
| DEF-03 — Email delivery | ⏳ Pending | `web/app/v1/accounts/route.ts:21-35`<br>`crates/boxwren-server/src/main.rs:257-277` | [BW-037](#bw-037), [BW-039](#bw-039), [BW-041](#bw-041) |
| DEF-04 — Billing | ⏳ Pending | `web/db/schema.sql:1-33`<br>`crates/boxwren-server/src/db.rs:40-65` | [BW-037](#bw-037), [BW-040](#bw-040), [BW-041](#bw-041) |
| DEF-05 — Dashboard live kill | ⏳ Pending | `web/app/dashboard/page.tsx:169-204`<br>`web/app/dashboard/page.tsx:399-415` | [BW-021](#bw-021), [BW-042](#bw-042) |

| Inferred gap | Audit line | Tasks |
| --- | --- | --- |
| Auth and account recovery | [Report L387](PROJECT_STATUS_REPORT.md#L387) | [BW-021](#bw-021), [BW-030](#bw-030), [BW-038](#bw-038), [BW-041](#bw-041) |
| Self-host trust boundary | [Report L388](PROJECT_STATUS_REPORT.md#L388) | [BW-017](#bw-017) |
| Resource use and cleanup | [Report L389](PROJECT_STATUS_REPORT.md#L389) | [BW-002](#bw-002), [BW-004](#bw-004), [BW-018](#bw-018), [BW-019](#bw-019) |
| Data integrity and execution errors | [Report L390](PROJECT_STATUS_REPORT.md#L390) | [BW-012](#bw-012), [BW-013](#bw-013), [BW-018](#bw-018) |
| Validation and error disclosure | [Report L391](PROJECT_STATUS_REPORT.md#L391) | [BW-014](#bw-014), [BW-015](#bw-015), [BW-016](#bw-016), [BW-025](#bw-025) |
| External policy | [Report L392](PROJECT_STATUS_REPORT.md#L392) | [BW-020](#bw-020) |
| Testing | [Report L393](PROJECT_STATUS_REPORT.md#L393) | [BW-005](#bw-005), [BW-006](#bw-006), [BW-007](#bw-007), [BW-009](#bw-009), [BW-010](#bw-010), [BW-011](#bw-011), [BW-013](#bw-013), [BW-023](#bw-023), [BW-025](#bw-025), [BW-028](#bw-028), [BW-034](#bw-034) |
| CI/CD and build integrity | [Report L394](PROJECT_STATUS_REPORT.md#L394) | [BW-011](#bw-011), [BW-024](#bw-024), [BW-033](#bw-033), [BW-034](#bw-034) |
| Observability and operations | [Report L395](PROJECT_STATUS_REPORT.md#L395) | [BW-022](#bw-022), [BW-032](#bw-032), [BW-035](#bw-035), [BW-036](#bw-036) |
| Documentation and packaging | [Report L396](PROJECT_STATUS_REPORT.md#L396) | [BW-008](#bw-008), [BW-009](#bw-009), [BW-010](#bw-010), [BW-026](#bw-026), [BW-027](#bw-027), [BW-034](#bw-034) |

## Acceptance commands

Run each named check from the repository root in a fresh shell, in the order given for that task. These commands are requirements for future implementation. Every applicable command must exit successfully, and every behavior and regression listed in the task must pass. The JSON repeats the full commands per task.

- Rust needs the workspace toolchain, formatting and lint components, Python development headers and both wasm32-wasip1 and wasm32-wasip2 targets. Use a supported native host with a C compiler and Go race support for G and C. Run the Python jobs once per indicated interpreter, with maturin in an active development environment. Set WHEEL_DIR to a new empty absolute directory and WHEEL_PYTHON to a separate clean virtual environment interpreter.
- Use Node 22 with type stripping, a disposable test-only Neon database and test credentials. BW-011 introduces typecheck and test:api. BW-023 introduces the second host in the integration suite. BW-028 introduces test:e2e. Install matching browser binaries using `cd web && npx playwright install chromium` after W and before B. Reuse the built output and test environment between shells.
- The fixture, packaging, release and recovery scripts are introduced by their first listed tasks. During implementation, set up isolated services, materialize the package fixtures and start only test servers. D covers whitespace for operations changes. Public probes require exact response checks as well as a successful command. U requires authorized synthetic credentials and disposable restore destinations.

| Check | Purpose | Required command |
| --- | --- | --- |
| D | Whitespace | `git diff --check` |
| F | Preview 2 fixtures | `cargo fmt --manifest-path tests/guests-p2/Cargo.toml --check && cargo build --manifest-path tests/guests-p2/Cargo.toml --target wasm32-wasip2 --release` |
| R | Rust quality, release and tests | `cargo fmt --all --check && cargo clippy --locked --workspace --all-targets -- -D warnings && cargo check --locked --workspace --all-targets && cargo build --locked --workspace --release && cargo test --locked --workspace --no-default-features` |
| I | Interpreter and CLI tests | `cargo test --locked -p boxwren --features interpreters --lib -- --test-threads=2 && cargo test --locked -p boxwren-cli --test cli -- --test-threads=1` |
| Z | Short and extended fuzz | `cargo test --locked -p boxwren --test fuzz_smoke --release && BOXWREN_FUZZ_ITERS=10000 cargo test --locked -p boxwren --test fuzz_smoke --release -- --ignored` |
| P | Crate packaging and consumer | `cargo package --locked -p boxwren --allow-dirty && python3 tests/package_consumer.py` |
| G | Native library and Go | `cargo build --locked -p boxwren-ffi --release && (cd bindings/go && test -z "$(gofmt -l *.go)" && go vet ./... && go build ./... && go test -race ./...)` |
| C | C consumer | `cc -Icrates/boxwren-ffi/include crates/boxwren-ffi/tests/consumer.c -Ltarget/release -Wl,-rpath,$PWD/target/release -lboxwren_ffi -o target/ffi-check && target/ffi-check` |
| Y | Local Python extension | `cd crates/boxwren-py && maturin develop --features extension-module && python -m unittest discover -s tests` |
| T | Isolated wheel | `cd crates/boxwren-py && maturin build --release --features extension-module --out "$WHEEL_DIR" && "$WHEEL_PYTHON" -m pip install --no-deps "$WHEEL_DIR"/*.whl && "$WHEEL_PYTHON" -m unittest discover -s tests` |
| X | Published snippets | `Extract displayed snippets and run from clean consumers, verify return 4 and test actual CLI flags. Correct sample cancellation and copy text.` |
| M | Benchmark reproductions | `cargo run -p boxwren --release --example startup && cargo build -p boxwren-cli --release && target/release/boxwren run tests/guests/clean.wat --report json && docker run --rm alpine:3.20 true` |
| S | Test server binary | `cargo build --locked -p boxwren-server --release` |
| W | Clean web checks and production build | `cd web && npm ci && npm run lint && npm run typecheck && npm test && npm run build` |
| A | API integration | `cd web && npm run test:api` |
| B | Browser and accessibility | `cd web && npm run test:e2e` |
| H | Workflow lint and dependency audit | `actionlint && cargo deny check && cargo audit` |
| Q | Publisher dry run | `Test ordinary push, valid release, malformed version, tag, missing credential, failing gate and retry without publishing. Promote the verified binary pin in a follow-up main change to avoid downloading an unreleased artifact.` |
| J | Server image | `docker build -f Dockerfile.server -t boxwren-server:check .` |
| L | Fly config, image and local checks | `fly config validate && docker build -f Dockerfile.server -t boxwren-server:check . && bash tests/check_fly.sh` |
| O | Public read-only probes | `curl -fsS --max-time 12 -o /dev/null -w '%{http_code}\n' https://boxwren.rejisterjack.com/ && curl -fsS --max-time 12 -o /dev/null -w '%{http_code}\n' https://boxwren.rejisterjack.com/dashboard && curl -fsS --max-time 12 -w '\n%{http_code}\n' https://boxwren.rejisterjack.com/healthz` |
| U | Synthetic journey and restore | `node tests/public_smoke.mjs && bash tests/restore_check.sh` |

## Phase-by-phase plan

Tasks appear in dependency order. The numbered instructions under each task give the sequence across packages. Paths are repository-relative. A modification to a future file names its creating prerequisite. For BW-008, the original asset paths are the source side of a move.

### Phase 1 · Runtime

Enforce the promised lifetime of guest execution and bound retained state. Keep schema v1 and preserve the host’s existing access decisions.

#### Whole-guest deadline

<a id="bw-001"></a>

##### BW-001 · Start one wall timer immediately before guest instantiation and carry it through completion

**boxwren** · fix · M · **Depends on** None

**Source** TIME-01

1. **Core** — Move deadline arming to the last point after compilation and host setup, before calling the raw instance constructor. Preserve the instant on all trap and early-return paths.
2. **WASI and scripts** — Reuse that helper before Preview 1 and component instantiation and the custom MicroPython path. Remove entry-time resets and update both timing documents.

- **boxwren** — Modify `crates/boxwren/src/run.rs`, `crates/boxwren/src/wasi.rs`, `crates/boxwren/src/interpreters.rs`, `crates/boxwren/tests/ship_core.rs`
- **Docs** — Modify `docs/ARCHITECTURE.md`, `docs/THREAT_MODEL.md`

**Acceptance**

- [ ] Compile first. Use the same start instant for failures, export, component and both script paths. Never reset it after initialization.
- [ ] Add looping-start and combined start/entry tests for raw and WASI. Assert timed_out, killed and fuel_exhausted stay distinct, sibling runs complete and cold interpreter compilation stays excluded.
- [ ] Pass [checks R + I](#acceptance-commands).

#### Bounded host decision journal

<a id="bw-002"></a>

##### BW-002 · Bound the shared event journal before allocating and avoid a final full clone

**boxwren** · fix · M · **Depends on** None

**Source** SANDBOX-01, inferred Resource use and cleanup

1. **Core** — Introduce a per-run journal that checks remaining event and byte allowances before copying guest memory or decoding paths. Truncate on valid UTF-8 boundaries.
2. **WASI and reports** — Route path, environment and network events through it. Move the buffer into the final report once and append one warning if any data was dropped.

- **boxwren** — Create `crates/boxwren/src/journal.rs` · Modify `crates/boxwren/src/lib.rs`, `crates/boxwren/src/run.rs`, `crates/boxwren/src/wasi.rs`, `crates/boxwren/tests/grants.rs`

**Acceptance**

- [ ] Saturate bounds without altering grant decisions. Apply the same byte budget to the raw guest slice before converting to a string. Preserve the existing Report fields.
- [ ] Retain up to 1024 events, 1 KiB UTF-8 per target and 64 KiB total target bytes. Transfer events on completion, add one schema-v1 warning on truncation and continue enforcing decisions.
- [ ] Test exact boundaries, invalid UTF-8, long paths, high counts, env name-only recording, socket denials and report serialization.
- [ ] Pass [checks R](#acceptance-commands).

<a id="bw-003"></a>

##### BW-003 · Record observable Preview 2 filesystem decisions in the same journal

**boxwren** · feature · L · **Depends on** BW-002

**Source** SANDBOX-01

1. **Guest fixtures** — Register a Preview 2 filesystem binary and exercise direct path calls against controlled preopens.
2. **WASI** — Wire a descriptor host adapter into the component linker. Delegate once per operation, record both operands where needed and forward the original result. Reuse BW-002 for every event.

- **boxwren** — Create `crates/boxwren/src/wasi_p2_fs.rs` · Modify `crates/boxwren/src/wasi.rs`, `crates/boxwren/tests/grants.rs`
- **Guest fixtures** — Create `tests/guests-p2/src/fs.rs` · Modify `tests/guests-p2/Cargo.toml`
- **Docs** — Modify `docs/ARCHITECTURE.md`

**Acceptance**

- [ ] Delegate filesystem descriptor path operations to the current WASI host including both paths for rename and link. Preserve errors and permission checks. Never invent events for guest-side failures.
- [ ] Test direct open, traversal, rename, write to a read-only mount, permitted read and journal limits. Existing network tests still pass.
- [ ] Pass [checks F + R](#acceptance-commands).

#### Compiled module retention

<a id="bw-004"></a>

##### BW-004 · Evict least recently used compiled modules under count and input-byte budgets

**boxwren** · chore · M · **Depends on** None

**Source** inferred Resource use and cleanup

1. **Core** — Pair the module lookup with recency and retained-byte accounting. Keep full-byte confirmation and promote hits within the existing engine lock.
2. **Concurrency** — Compile misses outside the lock, recheck on insert and evict oldest entries until both bounds hold. Leave live references usable and bypass oversized entries.

- **boxwren** — Modify `crates/boxwren/src/engine.rs`, `crates/boxwren/tests/ship_core.rs`
- **Docs** — Modify `docs/ARCHITECTURE.md`

**Acceptance**

- [ ] Bound each engine to 64 cached modules and 64 MiB of retained source bytes. Confirm byte equality on hits, compile outside the lock and avoid duplicate insertions. Components remain uncached.
- [ ] Test promotion, eviction, oversized bypass with small test budgets, concurrent reuse and execution after eviction. Distinguish source budget from native memory usage.
- [ ] Pass [checks R](#acceptance-commands).

#### Isolation regression suite

<a id="bw-005"></a>

##### BW-005 · Exercise isolation, bounded journals and interruption across guest types

**boxwren** · test · M · **Depends on** BW-001, BW-002, BW-003, BW-004

**Source** TIME-01, SANDBOX-01, inferred Testing

1. **Fixtures** — Add a looping start section with a bounded harness and explicit fuel headroom. Include invalid components and valid neighboring runs in the corpus.
2. **Runtime tests** — Run cold and cached cases, compare independent outcomes and bound journal size. Give the long fuzz case a fixed iteration count and record failing seeds.

- **boxwren** — Modify `crates/boxwren/tests/fuzz_smoke.rs`, `crates/boxwren/tests/ship_core.rs`, `crates/boxwren/tests/grants.rs`
- **Guest fixtures** — Create `tests/guests/src/start_loop.wat`

**Acceptance**

- [ ] Add deterministic startup, malformed component and simultaneous-run cases. Assert no panic, bounded reports and per-run classification. Keep extended fuzz opt-in and run it on release candidates.
- [ ] Pass [checks R + I + Z](#acceptance-commands).

### Phase 2 · CLI and SDKs

Fix script interruption before consolidating grant handling. Verify distribution from the point of view of a downstream Rust, C, Go or Python consumer.

#### Script cancellation and grants

<a id="bw-006"></a>

##### BW-006 · Pass one kill handle through both script runners

**boxwren-cli** · fix · M · **Depends on** BW-001

**Source** SIG-01, inferred Testing

1. **Runtime** — Introduce handle-aware source and file entry points. Check engine ownership before dispatch and pass the handle into MicroPython and QuickJS execution.
2. **CLI** — Forward the exact handle cloned into the signal handler. Use the existing readiness convention, keep stdout machine-readable and send a real signal from the process test.

- **boxwren** — Modify `crates/boxwren/src/interpreters.rs`
- **boxwren-cli** — Modify `crates/boxwren-cli/src/main.rs`, `crates/boxwren-cli/tests/cli.rs`

**Acceptance**

- [ ] Add handle-taking Python and JS file helpers. Keep current helpers as wrappers, reject foreign handles, forward the registered handle and emit readiness after handler installation.
- [ ] Run real looping scripts with ample fuel, send SIGINT after readiness, assert killed and exit 1 before timeout. Also test normal completion and disabled feature builds.
- [ ] Pass [checks R + I](#acceptance-commands).

<a id="bw-007"></a>

##### BW-007 · Unify script grant validation, WASI setup and journaling

**boxwren** · fix · L · **Depends on** BW-002, BW-006

**Source** CLI-04, inferred Testing

1. **WASI** — Extract common grant checks, preopens, environment recording and path hooks. Install the interpreter-specific imports only after the common policy is built.
2. **CLI** — Reserve the QuickJS work mount, guard temporary files through all returns and document unsupported socket calls and missing preopens for both runtimes.

- **boxwren** — Modify `crates/boxwren/src/interpreters.rs`, `crates/boxwren/src/wasi.rs`
- **boxwren-cli** — Modify `crates/boxwren-cli/src/main.rs`, `crates/boxwren-cli/tests/cli.rs`
- **Guest assets** — Modify `guests/interpreters/README.md`

**Acceptance**

- [ ] Use the common Preview 1 path and environment hooks with MicroPython stubs. Apply common network policy without adding host sockets. Warn when a guest lacks connect imports. Remove QuickJS temporary files on all exits.
- [ ] Test explicit and absent environment, read-only and writable mounts, denied opens, missing grants, network limitations and cleanup for both script languages.
- [ ] Pass [checks R + I](#acceptance-commands).

#### Rust distribution

<a id="bw-008"></a>

##### BW-008 · Ship both interpreters in the published Rust crate

**boxwren** · chore · M · **Depends on** BW-007

**Source** inferred Documentation and packaging

1. **Crate** — Relocate the two tracked guest binaries without regenerating them. Adjust include paths and package inclusion rules, then update the pinned refresh procedure.
2. **Distribution** — Inspect the archive file list and compare both asset digests with the baseline. Build isolated consumers against the extracted sources with default and interpreter features.

- **boxwren** — Create `crates/boxwren/guests/micropython-wasi.wasm`, `crates/boxwren/guests/qjs-wasi.wasm` · Modify `crates/boxwren/Cargo.toml`, `crates/boxwren/src/interpreters.rs`
- **Guest assets** — Modify `guests/interpreters/README.md`, `guests/interpreters/micropython-wasi.wasm`, `guests/interpreters/qjs-wasi.wasm`
- **Integration checks** — Create `tests/package_consumer.py`

**Acceptance**

- [ ] Treat modifications to both original guest files as relocation to the create paths. Verify packaged bytes equal the original tracked assets.
- [ ] Move pinned assets from guests/interpreters into the crate with unchanged bytes and provenance. Update include paths and refresh instructions. Keep default feature off.
- [ ] From the unpacked package build a temporary consumer twice, with and without interpreters, and run Python and JS hello cases with the feature enabled.
- [ ] Pass [checks R + I + P](#acceptance-commands).

#### Native ABI and Go

<a id="bw-009"></a>

##### BW-009 · Publish C declarations and exercise native ownership from Go and C

**boxwren-ffi** · chore · M · **Depends on** BW-006

**Source** inferred Testing, inferred Documentation and packaging

1. **FFI** — Inventory exported functions and map pointer ownership, error strings, null checks and lifetime rules into a standalone C header and consumer.
2. **Go** — Check embedded declarations against the header, exercise cancellation and frees, then document linking from a clean checkout and a downloaded Go module.

- **boxwren-ffi** — Create `crates/boxwren-ffi/include/boxwren.h`, `crates/boxwren-ffi/tests/consumer.c` · Modify `crates/boxwren-ffi/src/lib.rs`
- **Go** — Modify `bindings/go/boxwren.go`, `bindings/go/boxwren_test.go`, `bindings/go/README.md`

**Acceptance**

- [ ] Copy the standalone public header with a released FFI library. Keep cgo declarations usable from a downloaded Go submodule without a sibling crate, and test for drift by comparing signatures against the header.
- [ ] Provide one C-compatible header for the existing symbols, keep the cgo preamble aligned, document native library loading and guard invalid arguments consistently.
- [ ] Compile and run the C consumer and Go tests for success, rejected grant, null handling, kill and freeing strings and handles.
- [ ] Pass [checks R + G + C](#acceptance-commands).

#### Python consumers

<a id="bw-010"></a>

##### BW-010 · Check the public Python module, GIL release and report compatibility

**boxwren-py** · test · M · **Depends on** BW-005, BW-007, BW-008

**Source** inferred Testing, inferred Documentation and packaging

1. **Python** — Add a public consumer test with an explicit kill argument and the real report shape. Run a cancelling thread with a bounded join while another guest succeeds.
2. **Packaging** — Exercise the development extension first and a fresh wheel environment second. Align the two readmes with the tested calls.

- **boxwren-py** — Create `crates/boxwren-py/tests/test_consumer.py` · Modify `crates/boxwren-py/README.md`
- **Docs** — Modify `README.md`

**Acceptance**

- [ ] Run against both the local extension and an isolated wheel install.
- [ ] Pass kill explicitly in documentation, use boxwren_py.Engine and schema-v1 status.kind.
- [ ] Test import, return value 4, grant failure, two Python threads cancelling one loop and a surviving sibling. Run on Python 3.12 and 3.13 in isolated environments.
- [ ] Pass [checks R + Y + T](#acceptance-commands).

### Phase 3 · HTTP services

Start with test infrastructure and atomic credential writes. Validate requests before admission, supervise execution and expose a shared contract before any dashboard changes.

#### Web quality checks and test infrastructure

<a id="bw-011"></a>

##### BW-011 · Make lint and test typechecking reproducible before backend work

**web** · infra · M · **Depends on** None

**Source** inferred Testing, inferred CI/CD and build integrity

1. **Web tooling** — Pin compatible lint and TypeScript tooling, update the lockfile, include tests in a separate no-emit check and keep the current unit suite working.
2. **API harness** — Add a test-only database guard, initial schema bootstrap, production server lifecycle, health wait and teardown on failures. Register the API test command.

- **Web** — Create `web/tsconfig.tests.json`, `web/eslint.config.mjs` · Modify `web/package.json`, `web/package-lock.json`, `web/tsconfig.json`
- **Next API** — Create `web/tests/api/smoke.test.mjs`, `web/tests/api/harness.mjs`

**Acceptance**

- [ ] Configure TypeScript execution for all existing and new tests, including extensionless module resolution. Use scripts test:api and test:e2e only once introduced.
- [ ] Use ESLint with the Next-compatible preset, add typecheck for app and TS tests with no emit, preserve npm test and add test:api to boot Next against a disposable Neon database. Require a test-only URL and refuse the production URL.
- [ ] Clean Node 22 install has no interactive setup. Smoke test hits health, asserts boot failure without a URL and cleans up the process.
- [ ] Pass [checks W + A](#acceptance-commands).

#### Atomic key lifecycle

<a id="bw-012"></a>

##### BW-012 · Make SQLite account operations and last-key removal atomic

**boxwren-server** · fix · M · **Depends on** None

**Source** AUTH-06, inferred Data integrity and execution errors

1. **SQLite** — Put account creation with first key, account deletion and revocation in database methods using one immediate transaction per operation. Roll back partial failures.
2. **Axum** — Replace handler-side list and delete with typed outcomes. Exercise the router concurrently with two independent callers and authenticate with the surviving key.

- **boxwren-server** — Modify `crates/boxwren-server/src/db.rs`, `crates/boxwren-server/src/main.rs`

**Acceptance**

- [ ] Use immediate transactions for initial account and key creation, account deletion, and ownership check, remaining-key check and revoke. Keep one connection guard through commit. Return 404 for non-owners and 400 for the last key.
- [ ] Inject failures between writes. Race independent requests to revoke two keys. Expect exactly one 204 and a surviving authenticating key. Preserve existing rows on upgrade.
- [ ] Pass [checks R](#acceptance-commands).

<a id="bw-013"></a>

##### BW-013 · Serialize all Neon key mutations per account

**web-api** · fix · M · **Depends on** BW-011

**Source** AUTH-06, inferred Data integrity and execution errors, inferred Testing

1. **Neon** — Put account row locks around issue, revoke and delete in both the fresh schema and migration 001. Recheck ownership and key count after lock acquisition.
2. **Next API** — Switch all three operations to the database functions only after migration. Exercise duplicate requests with independent database sessions.

- **Neon** — Create `web/db/migrations/001_key_mutations.sql` · Modify `web/db/schema.sql`
- **Next API** — Create `web/tests/api/key-race.test.mjs` · Modify `web/app/v1/keys/[id]/route.ts`, `web/app/v1/keys/route.ts`, `web/app/v1/me/route.ts`

**Acceptance**

- [ ] Fresh schema and additive migration must yield equivalent functions and constraints. Roll back app first, keep compatible functions until drained.
- [ ] Apply idempotent PostgreSQL functions first. Lock the account row then count and delete in separate statements in one transaction. Use the same lock order for issuance and deletion. Preserve 204, 400 and 404 semantics.
- [ ] Run the migration twice, race two different revokes, issuance, duplicate revoke and account deletion on independent connections. Assert no orphan or lockout.
- [ ] Pass [checks W + A](#acceptance-commands).

#### Request validation and error handling

<a id="bw-014"></a>

##### BW-014 · Validate run bodies and normalize resource limits before policy or execution

**web-api** · fix · M · **Depends on** BW-011

**Source** SEC-03, inferred Validation and error disclosure

1. **Next API** — Validate unknown JSON, module choice, byte length, entry, wait and argv before calling preflight. Decode once and pass a normalized request to execution.
2. **CLI adapter** — Default sub-unit limits before flooring. Apply maxima and keep the module placeholder and guest argument separator isolated from user values.

- **Next API** — Create `web/lib/validation.ts`, `web/tests/api/run.test.mjs` · Modify `web/lib/hosted-command.ts`, `web/lib/run.ts`, `web/app/v1/runs/route.ts`, `web/lib/run.test.ts`

**Acceptance**

- [ ] Reject null, wrong types, invalid entry, malformed base64, missing or empty module and NUL argv with 400. Preserve base64 precedence and the separator. Default numbers below one, floor and cap larger finite numbers. Ignore public grants and reject wait=false.
- [ ] Test fractions, integer boundaries, malformed inputs, flag-like argv, 64/65 arguments and 32 MiB at helper level. No admission, child or run insert after failed validation.
- [ ] Pass [checks W + A](#acceptance-commands).

<a id="bw-015"></a>

##### BW-015 · Validate account and key input and normalize safe HTTP failures

**web-api** · fix · M · **Depends on** BW-013, BW-014

**Source** inferred Validation and error disclosure

1. **Shared web library** — Narrow unknown values before string operations and measure UTF-8 bytes consistently. Map expected failures to public messages and correlate internal failures by request ID.
2. **Next API** — Apply the same boundary to account, key and run routes, including rejected child results. Log redacted failure categories only.

- **Next API** — Create `web/tests/api/errors.test.mjs` · Modify `web/lib/validation.ts` (from BW-014), `web/lib/email.ts`, `web/lib/api.ts`, `web/app/v1/accounts/route.ts`, `web/app/v1/keys/route.ts`, `web/app/v1/keys/[id]/route.ts`, `web/app/v1/me/route.ts`, `web/app/v1/runs/route.ts`, `web/app/v1/runs/[id]/route.ts`, `web/app/v1/runs/[id]/kill/route.ts`, `web/lib/email.test.ts`, `web/lib/run.ts`

**Acceptance**

- [ ] Use trimmed lowercase email, one internal @, no whitespace, max 320 UTF-8 bytes and trimmed key name 1–80 bytes. Reject wrong shapes before trim. Preserve plain text errors, attach request IDs, never return database, CLI or provider details.
- [ ] Test multibyte boundaries, null and numeric fields, conflicts, bad auth and thrown dependencies. Assert safe error bodies and no secret logs.
- [ ] Pass [checks W + A](#acceptance-commands).

<a id="bw-016"></a>

##### BW-016 · Match account validation and safe error responses in Axum

**boxwren-server** · fix · M · **Depends on** BW-012

**Source** inferred Validation and error disclosure

1. **Axum** — Centralize body rejection, normalization and byte limits in the request layer, mirroring the web contract. Preserve the authorization and quota checks.
2. **Server errors** — Map typed database and execution outcomes to public responses. Keep diagnostics in redacted logs keyed by request ID.

- **boxwren-server** — Create `crates/boxwren-server/src/validation.rs`, `crates/boxwren-server/src/errors.rs` · Modify `crates/boxwren-server/src/main.rs`

**Acceptance**

- [ ] Map invalid JSON/object types to 400, use the same UTF-8 limits and email rules, preserve existing valid API keys and map DB failures to generic 500 with a request ID.
- [ ] Exercise Unicode limits, duplicate signup, malformed JSON and disk errors. Preserve typed owner, rate and authorization responses.
- [ ] Pass [checks R](#acceptance-commands).

#### Self-host enrollment and permissions

<a id="bw-017"></a>

##### BW-017 · Restrict non-loopback enrollment and grant authority

**boxwren-server** · feature · L · **Depends on** BW-016

**Source** inferred Self-host trust boundary

1. **Axum** — Resolve the effective bind address after configuration overrides. Outside loopback require X-Boxwren-Enrollment to match BOXWREN_ENROLLMENT_TOKEN for signup. Disable exposed signup when unset.
2. **Policy** — Reject host grant requests and clamp exposed resources before resolving paths, environment or DNS. Document the operator workflow and keep the token off clients.

- **boxwren-server** — Create `crates/boxwren-server/src/access.rs` · Modify `crates/boxwren-server/src/main.rs`, `crates/boxwren-server/src/policy.rs`
- **Docs** — Modify `docs/HOSTED.md`, `docs/THREAT_MODEL.md`

**Acceptance**

- [ ] Keep local trusted defaults on loopback only. Use the resolved bind address after PORT. On exposed binds require operator enrollment authorization via X-Boxwren-Enrollment and BOXWREN_ENROLLMENT_TOKEN, reject all dir, env and network grants before resolving them, and cap resources at library defaults. Keep authenticated local kill. No browser-embedded operator secret.
- [ ] Test bind override, missing and invalid enrollment credential, unauthorized grants, oversized limits and unchanged loopback behavior.
- [ ] Pass [checks R](#acceptance-commands).

#### Execution lifecycle and storage

<a id="bw-018"></a>

##### BW-018 · Make run insertion, concurrency, completion and cleanup reliable

**boxwren-server** · fix · L · **Depends on** BW-012, BW-016

**Source** inferred Resource use and cleanup, inferred Data integrity and execution errors

1. **SQLite** — Persist the running row before handle registration. Reconcile abandoned rows at startup and use guarded terminal updates that cannot resurrect deleted accounts.
2. **Axum** — Acquire capacity first. Give the worker sole ownership of execution, completion retries, permits and cleanup. Return a result through a channel for synchronous calls and an ID for asynchronous calls.

- **boxwren-server** — Create `crates/boxwren-server/src/execution.rs` · Modify `crates/boxwren-server/src/main.rs`, `crates/boxwren-server/src/db.rs`

**Acceptance**

- [ ] Acquire one of four worker slots or return 429. Insert before registering the kill handle. Use a single supervised task for wait and async, drop handles and permits even on cancellation or panic. Retry terminal writes twice, log persistent failures and mark stale running rows rejected on startup.
- [ ] Test disconnect, failed insert, panic, failed update, restart reconciliation, account deletion and rejection of cross-owner kills.
- [ ] Pass [checks R](#acceptance-commands).

<a id="bw-019"></a>

##### BW-019 · Bound CLI process output and prune expired rate buckets

**web-api** · fix · M · **Depends on** BW-013, BW-014, BW-015

**Source** inferred Resource use and cleanup

1. **Neon** — Add the window index via migration 002 and fresh schema. Delete expired buckets in bounded batches off the admission critical path.
2. **Next process runner** — Use one child supervisor for ordinary and interrupt runs. Count bytes while streaming, enforce a common retry deadline and release slots only after child exit and cleanup.

- **Next API** — Create `web/lib/process.test.ts`, `web/tests/api/rate.test.mjs` · Modify `web/lib/cli.ts`, `web/lib/demo.ts`, `web/lib/run.ts`, `web/lib/api.ts`
- **Neon** — Create `web/db/migrations/002_rate_retention.sql` · Modify `web/db/schema.sql`

**Acceptance**

- [ ] Share process-slot and output limits across run and demo. Preserve historical API keys and reports.
- [ ] Share child supervision across normal and interrupt paths. Enforce four children per process, 16 MiB stdout and 64 KiB stderr, hard-stop and clean temporary data on timeout, abort or overflow. Cap total demo retry duration. Add a time index and bounded opportunistic deletion of counters older than 24 hours.
- [ ] Verify large valid escaped output, overflow, hung child, concurrent admission and quota reset without deleting active counters. No automatic report deletion.
- [ ] Pass [checks W + A](#acceptance-commands).

#### Policy deadlines

<a id="bw-020"></a>

##### BW-020 · Bound Keywarden calls on both hosts and reject unavailable policy safely

**services** · fix · M · **Depends on** BW-014, BW-015, BW-016, BW-017, BW-018, BW-019

**Source** inferred External policy

1. **Both services** — Start the request clock on entry. Normalize and check authority before submitting the existing account and entry payload. Share allow, deny and unavailable classifications.
2. **Next API and Axum** — Bound policy I/O, including body reads. Reserve response and persistence time on the hosted path. Reject exhausted budgets before launching a guest.

- **boxwren-server** — Modify `crates/boxwren-server/src/policy.rs`, `crates/boxwren-server/src/main.rs`
- **Next API** — Create `web/lib/policy.ts`, `web/tests/api/policy.test.mjs` · Modify `web/app/v1/runs/route.ts`, `web/lib/run.ts`
- **Docs** — Modify `docs/INTEGRATIONS.md`

**Acceptance**

- [ ] Validate and authorize first. Skip an unset URL. Use a one-second deadline, 403 on explicit denial and 503 on timeout or transport failure. Cap web child time at the lesser of 12 seconds and remaining request time minus two seconds.
- [ ] Test allow, deny, slow, offline and empty configuration on both services. No denied run starts or persists. Do not forward upstream body text.
- [ ] Pass [checks R + W + A](#acceptance-commands).

#### Identity and server capabilities

<a id="bw-021"></a>

##### BW-021 · Expose active credential identity and live-run capability on both services

**services** · feature · M · **Depends on** BW-012, BW-013, BW-015, BW-016, BW-018

**Source** DEF-05, inferred Auth and account recovery

1. **SQLite and Neon** — Select the authenticating key identifier alongside account identity. Keep credential hashes and key bytes internal.
2. **Both APIs** — Extend the identity response with the key identifier and live-run capability. Document current key lifetime, rotation, operator recovery and no recovery by email alone.

- **boxwren-server** — Modify `crates/boxwren-server/src/db.rs`, `crates/boxwren-server/src/main.rs`
- **Next API** — Create `web/tests/api/me.test.mjs` · Modify `web/lib/api.ts`, `web/app/v1/me/route.ts`, `web/app/v1/keys/route.ts`, `web/lib/db.ts`
- **Docs** — Modify `docs/HOSTED.md`

**Acceptance**

- [ ] Return the authenticated key ID so a client can verify same-account rotation. Keep last-key protection on every mutation path.
- [ ] Add optional active_key_id and capabilities.live_kill to GET /v1/me, true only in Axum. Keep id and email. Retain existing account-wide keys until revocation, no automatic expiry. Document rotation, lost-key handling and local recovery via operator verification.
- [ ] Assert no hash or raw credential in responses. Test two keys, revoked token, valid owners and absence of capability fallback for older clients.
- [ ] Pass [checks R + W + A](#acceptance-commands).

#### Health and diagnostics

<a id="bw-022"></a>

##### BW-022 · Separate readiness from liveness and instrument both hosts

**services** · infra · M · **Depends on** BW-018, BW-019, BW-020

**Source** inferred Observability and operations

1. **Axum and Next** — Add bounded dependency checks separate from liveness. Check SQLite and engine availability on Axum, Neon and executable staging on Next. Include the readiness route in binary tracing.
2. **Operations** — Correlate requests, policy time, process pressure, terminal failures and stale-run counts. Emit only bounded fields and verify redaction with synthetic secrets.

- **boxwren-server** — Modify `crates/boxwren-server/src/main.rs`, `crates/boxwren-server/src/db.rs`, `crates/boxwren-server/src/policy.rs`
- **Next API** — Create `web/app/readyz/route.ts`, `web/lib/telemetry.ts`, `web/tests/api/readiness.test.mjs` · Modify `web/lib/cli.ts`, `web/lib/run.ts`, `web/app/v1/runs/route.ts`, `web/lib/policy.ts` (from BW-020)
- **Web** — Modify `web/next.config.mjs`

**Acceptance**

- [ ] Keep /healthz static. Add /readyz with a one-second DB check plus engine or executable readiness, returning generic 200 or 503. Emit structured timings, status, queue pressure, policy and persistence failure counters through logs. No credentials or payloads.
- [ ] Fail each dependency in isolation, verify healthy liveness and failed readiness, trace correlation and redacted logs.
- [ ] Pass [checks R + W + A](#acceptance-commands).

#### HTTP contract parity

<a id="bw-023"></a>

##### BW-023 · Reconcile the common OpenAPI contract and test both HTTP implementations

**services** · test · M · **Depends on** BW-013, BW-014, BW-015, BW-016, BW-017, BW-018, BW-019, BW-020, BW-021, BW-022

**Source** GAP-03, inferred Testing

1. **Contract** — Inventory paths per host, describe request alternatives, statuses, authentication and capability differences, and lint the updated OpenAPI document in the API test command.
2. **Integration** — Start a release Axum binary with temporary SQLite and a built Next app with isolated Neon. Compare response shapes, ownership and error behavior. Reserve demo assertions for BW-025.

- **Docs** — Modify `docs/openapi.yaml`, `docs/HOSTED.md`
- **Next API** — Create `web/tests/api/contract.test.mjs` · Modify `web/tests/api/harness.mjs` (from BW-011)
- **Web** — Modify `web/package.json`, `web/package-lock.json`

**Acceptance**

- [ ] Use disposable PostgreSQL/Neon and SQLite endpoints, stub credentials and no production network calls. Keep optional operations excluded from the default capability profile.
- [ ] Add anyOf module input requirements, document precedence, capabilities, enrollment, readiness, 400/401/403/404/409/429/503 where applicable, and reserve demo for the Next server. Validate spec and compare registered methods for both hosts.
- [ ] Run shared create, key, revoke, list, fetch, live and refused kill, invalid input, quota and isolation cases against isolated databases. Extend the demo portion in Phase 4.
- [ ] Pass [checks R + W + A](#acceptance-commands).

### Phase 4 · Web experience

Ensure production functions can run the pinned binary. Fix the public demo and published examples before relying on them in interactive flows.

#### Production CLI distribution

<a id="bw-024"></a>

##### BW-024 · Verify release binaries and trace run, demo and readiness handlers

**web** · infra · M · **Depends on** BW-011, BW-019, BW-022

**Source** WEB-02, inferred CI/CD and build integrity

1. **Build** — Record independently verified version, platform, asset and digest tuples. Download to a temporary path, verify before making executable and rename atomically.
2. **Next runtime** — Explicitly trace all three CLI users, stage once per process and reset after a failed copy. Run from traced outputs with the original bin directory inaccessible.

- **Web** — Create `web/scripts/cli-assets.json` · Modify `web/scripts/fetch-boxwren.mjs`, `web/next.config.mjs`
- **Next API** — Create `web/tests/api/bundle.test.mjs` · Modify `web/lib/cli.ts`

**Acceptance**

- [ ] Pin SHA-256 per version and target using independently verified assets. Verify before chmod and atomic rename, reject unpinned versions and unsupported targets. Select Darwin arm64 or Linux x64 explicitly. Trace /readyz, /v1/demo and /v1/runs and share one staging promise, clearing failed copies.
- [ ] Exercise bad digest, partial download, concurrent first use and unsupported platform. Check production trace manifests and execute both routes in isolated bundle smoke tests.
- [ ] Pass [checks S + W + A](#acceptance-commands).

#### Public demo contract

<a id="bw-025"></a>

##### BW-025 · Return controlled demo errors and bind actions to scenarios

**web-api** · fix · M · **Depends on** BW-015, BW-019, BW-023, BW-024

**Source** API-03, inferred Validation and error disclosure, inferred Testing

1. **Next API** — Validate scenario and action as a pair using the shared body guard. Keep the current rate check first and reject invalid combinations before dispatch.
2. **Demo** — Use BW-019 for both the interrupt handshake and normal execution. Return sanitized failures and add the Next-only operation to the contract suite.

- **Next API** — Create `web/tests/api/demo.test.mjs` · Modify `web/app/v1/demo/route.ts`, `web/lib/demo.ts`, `web/lib/validation.ts` (from BW-014), `web/lib/demo.test.ts`, `web/tests/api/contract.test.mjs` (from BW-023)
- **Docs** — Modify `docs/openapi.yaml`

**Acceptance**

- [ ] Reject non-objects, wrong types, unknown scenarios and unsupported actions before spawning. Default omitted action to run. Accept kill only for loop. Preserve 30/minute gate, generic 503 and safe cleanup.
- [ ] Test invalid JSON, null, numeric scenario, all four real CLI scenarios, kill handshake, timeout, 429 and missing binary. No internal messages in responses.
- [ ] Pass [checks S + W + A](#acceptance-commands).

#### Executable onboarding and benchmark guides

<a id="bw-026"></a>

##### BW-026 · Replace unsupported quickstarts with tested public API examples

**web** · fix · M · **Depends on** BW-008, BW-009, BW-010, BW-011

**Source** GUIDE-01, inferred Documentation and packaging

1. **SDKs** — Establish one add fixture and runnable Rust, Python, Go and CLI samples. Link only tested integrations and describe native library prerequisites.
2. **Web and docs** — Render the same checked strings in install and feature sections. Check copied content from isolated consumers and remove unsupported installer and framework claims.

- **Web** — Create `web/lib/examples.ts` · Modify `web/app/components/InstallTabs.tsx`, `web/app/components/BentoFeatures.tsx`, `web/app/page.tsx`
- **Docs** — Modify `README.md`
- **Go** — Modify `bindings/go/README.md`
- **boxwren-py** — Modify `crates/boxwren-py/README.md`
- **Integration checks** — Create `tests/check_examples.py`

**Acceptance**

- [ ] Use a temporary Python virtual environment, Go native linking path and isolated Rust consumer. Copy the Go instructions from a checkout until nested tags exist.
- [ ] Use one self-contained add guest and actual Rust RunRequest, Python Engine.execute with status.kind and Go New/Execute JSON signatures. Replace installer pipe with release instructions. Require checkout and local FFI for Go until a submodule release is verified. Remove unsupported framework and header claims.
- [ ] python3 tests/check_examples.py
- [ ] Pass [checks P + G + Y + X + W](#acceptance-commands).

<a id="bw-027"></a>

##### BW-027 · Publish reproducible warm, cold and Docker commands

**web** · fix · S · **Depends on** BW-011

**Source** GUIDE-02, inferred Documentation and packaging

1. **Fixtures** — Add a minimal cold command guest. Run the existing startup example, cold CLI and Docker separately, recording environment, sample size and cache state.
2. **Site** — Align chart, surrounding copy and benchmark document with the measured operations. Remove unsupported comparisons and separate historical samples from reproduction commands.

- **Web** — Modify `web/app/components/BenchmarkChart.tsx`, `web/app/page.tsx`
- **Docs** — Modify `docs/BENCHMARKS.md`
- **Guest fixtures** — Create `tests/guests/clean.wat`

**Acceptance**

- [ ] Check the displayed commands against a clean checkout. Repeat each case and report the run count, units and observed variation. Separate Docker image pulls from measured startup.
- [ ] Use the real startup example and a minimal _start WAT for cold CLI. Remove unsupported cloud, multiplier and deterministic claims. Identify measured operations, host, historical date and samples.
- [ ] Pass [checks M + W](#acceptance-commands).

#### Browser test infrastructure

<a id="bw-028"></a>

##### BW-028 · Add production browser and accessibility coverage

**web** · test · M · **Depends on** BW-011, BW-023, BW-024, BW-025

**Source** inferred Testing

1. **Browser tooling** — Add locked Playwright and axe tooling, production server fixtures and cleanup. Reuse the isolated API setup and stub external dependencies.
2. **Web** — Register test:e2e and run keyboard, focus, narrow and wide viewport checks with explicit page-error and accessibility assertions.

- **Web** — Create `web/playwright.config.ts`, `web/tests/e2e/base.spec.ts`, `web/tests/e2e/fixtures.ts` · Modify `web/package.json`, `web/package-lock.json`

**Acceptance**

- [ ] Add Playwright and axe, define test:e2e, provision isolated Next and Axum endpoints with ephemeral test data. Use deterministic policy stubs and no live credentials.
- [ ] Run keyboard, focus, desktop and 360px mobile checks on home and dashboard. Fail on unhandled page errors, serious accessibility findings or leaked fixtures.
- [ ] Validate the Playwright configuration and fixtures in the no-emit check. Use the isolated test database and shut down both child servers even when assertions fail.
- [ ] Pass [checks S + W + B](#acceptance-commands).

#### Interactive sandbox

<a id="bw-029"></a>

##### BW-029 · Make hero actions and displayed payloads match real execution

**web** · fix · S · **Depends on** BW-025, BW-028

**Source** UI-02

1. **Hero** — Bind each snippet, selected action and returned report to one request ID. Show the separate interrupt demonstration only for loop.
2. **Browser tests** — Exercise slow responses, unavailable service, rate limits, retry and both report views against the real scenario definitions.

- **Web** — Create `web/tests/e2e/hero.spec.ts` · Modify `web/app/components/HeroSandbox.tsx`

**Acceptance**

- [ ] Use actual 127.0.0.1:1 and 2+2 examples. Show a separate Run kill example action only for loop, freeze selection during request and ignore stale responses.
- [ ] Verify secret path, network decision, return 4, timeout, killed, report/JSON agreement, retry, 429 and 503.
- [ ] Pass [checks S + W + B](#acceptance-commands).

#### Dashboard sessions and mutations

<a id="bw-030"></a>

##### BW-030 · Validate dashboard credentials and recover failed actions

**web** · fix · L · **Depends on** BW-021, BW-023, BW-028

**Source** UI-04, inferred Auth and account recovery

1. **Dashboard client** — Verify pasted and restored credentials before committing state. Abort superseded requests and clear session data across tabs on invalidation.
2. **Dashboard UI** — Guard mutations, require a validated same-account replacement before active-key deletion and expose transport and clipboard recovery. Explain browser storage in privacy copy.

- **Web** — Create `web/lib/dashboard-client.ts`, `web/tests/e2e/dashboard.spec.ts` · Modify `web/app/dashboard/page.tsx`, `web/app/privacy/page.tsx`

**Acceptance**

- [ ] Validate /me before persisting a pasted key. Clear revoked state on 401 and synchronize sign-out across tabs. Require a validated replacement before revoking the active key. Replace scoped-key copy. Disable duplicate actions, catch transport and clipboard errors and cancel stale refreshes.
- [ ] Verify bad paste preserves the previous account, rotation, double submits, sign-out, deletion, network failure and correct report selection under reordered responses.
- [ ] Pass [checks S + W + B](#acceptance-commands).

#### Root error recovery

<a id="bw-031"></a>

##### BW-031 · Add safe root render recovery

**web** · fix · S · **Depends on** BW-028

**Source** GAP-02

1. **Web** — Add the root HTML boundary with independent styling and safe retry and home actions. Preserve route-specific recovery and the existing 404.
2. **Browser tests** — Inject faults in a disposable build at both layout and segment level. Verify focus, retry and redaction with the fixture removed for release.

- **Web** — Create `web/app/global-error.tsx`, `web/tests/e2e/errors.spec.ts` · Modify `web/app/error.tsx`, `web/app/globals.css`

**Acceptance**

- [ ] Provide a self-contained html/body global boundary with retry and home. Keep the segment boundary and omit thrown messages. Inject errors only in an isolated test build.
- [ ] Check root and route failure, recovery, keyboard focus and secret redaction. Existing 404 stays intact.
- [ ] Pass [checks S + W + B](#acceptance-commands).

### Final phase · Delivery

Start outage diagnosis immediately, independently of code delivery. Protect subsequent releases and finish with a recorded smoke test, restore and rollback drill.

#### Public outage recovery

<a id="bw-032"></a>

##### BW-032 · Diagnose and restore the disabled public origin using the last known-good deployment

**operations** · infra · M · **Depends on** None

**Source** LIVE-01, inferred Observability and operations

1. **Operations** — Reprobe the three public URLs, correlate the domain and deployment with provider events, identify the restriction and record the last verified healthy revision.
2. **Recovery** — Clear only authorized restrictions, restore the verified revision if needed, then attach time-stamped responses and revision evidence to the runbook. Escalate unresolved account actions to the owner.

- **Docs** — Create `docs/OPERATIONS.md` · Modify `docs/HOSTED.md`

**Acceptance**

- [ ] Add the three-URL smoke procedure and a recording template to the runbook. Recheck status, body and deployment identifier after any provider action.
- [ ] Identify the project, domain mapping, provider restriction and actual deployment SHA. Record the reason. Restore the last authorized healthy deployment after the provider restriction is cleared. Any paid or account-level remediation requires owner authorization. Never redirect the public origin to the grant-capable server.
- [ ] Record exact HTTP 200 for the homepage, dashboard and health endpoint, with body ok for health. Keep blocked until proven. No billing cause assumed.
- [ ] Pass [checks D + O](#acceptance-commands).

#### Deployment and publication controls

<a id="bw-033"></a>

##### BW-033 · Fail closed for missing and non-main deployment refs

**delivery** · infra · M · **Depends on** BW-011

**Source** DEPLOY-01, inferred CI/CD and build integrity

1. **Delivery** — Replace the inline ignore expression with a tested build decision. Reject missing or ambiguous metadata and preserve the provider’s inverted exit convention.
2. **Web tests** — Run the configured command in isolated environments for main, tag, pull request, empty, missing and non-main refs. Check deployed project overrides separately.

- **Web** — Create `web/scripts/check-deploy-ref.mjs`, `web/lib/deploy-ref.test.ts` · Modify `web/vercel.json`
- **Docs** — Modify `README.md`

**Acceptance**

- [ ] Require an exact main branch and reject ambiguous refs. Exit 0 from the ignore command for empty, missing, PR, tag and other branch metadata. Preserve local npm build behavior.
- [ ] Spawn the configured command against a ref matrix. Assert exit 1 only for main and verify effective project settings match.
- [ ] Pass [checks W](#acceptance-commands).

<a id="bw-034"></a>

##### BW-034 · Gate every publisher on the same validated commit

**delivery** · infra · L · **Depends on** BW-005, BW-008, BW-009, BW-010, BW-023, BW-024, BW-025, BW-026, BW-027, BW-028, BW-029, BW-030, BW-031, BW-033

**Source** inferred Testing, inferred CI/CD and build integrity, inferred Documentation and packaging

1. **CI** — Make main CI the orchestrator. Run the complete test matrix on one SHA, verify versions and prepare immutable artifacts, header and checksums before publishing.
2. **Release** — Convert publishers into protected reusable jobs consuming only the tested SHA and artifacts. Rehearse failure and retry without uploads, then update pins separately after release.

- **Delivery** — Modify `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `.github/workflows/python-wheels.yml`
- **Integration checks** — Create `tests/release_checks.py`
- **Docs** — Modify `README.md`, `docs/HOSTED.md`

**Acceptance**

- [ ] Use a disposable test Neon branch with test-only credentials. Protect publishing environments from forked code. Use mocked providers if optional features are enabled.
- [ ] Keep a main-push CI orchestrator. Invoke release and wheel jobs via workflow_call only after all gates pass and subject and manifest versions agree. Preserve environment secrets, scope permissions and avoid tag overwrite. Make the main branch deployment a staged build until checks pass and verify the promoted deployment SHA. Include header and asset digests. Run production bundle, API, E2E, package, image and release-candidate fuzz checks with isolated services.
- [ ] python3 tests/release_checks.py
- [ ] Pass [checks F + R + I + Z + P + G + C + Y + T + X + M + W + A + B + H + Q + J](#acceptance-commands).

#### Fly persistence and availability

<a id="bw-035"></a>

##### BW-035 · Configure single-machine Fly health and persistent data checks

**operations** · infra · M · **Depends on** BW-017, BW-022

**Source** DEVOPS-04, inferred Observability and operations

1. **Fly** — Declare liveness, verify listen port and writable mount, check the intended machine inventory before rollout and alert separately on failed readiness.
2. **Operations** — Boot the image with disposable persistent storage, create a fixture, force a restart and validate recovery. Record inventory and backup requirements in the hosting guide.

- **Delivery** — Modify `fly.toml`, `Dockerfile.server`
- **Docs** — Modify `docs/HOSTED.md`
- **Integration checks** — Create `tests/check_fly.sh`

**Acceptance**

- [ ] Add HTTP /healthz probe on 8787 and separate readiness alert, keep HTTPS and /data. Enforce exactly one machine through a deployment preflight count. Document volume backup and supervised restart.
- [ ] Run the deployment preflight with a read-only machine inventory and a missing-inventory case. Fail closed for any count other than one.
- [ ] Smoke with mounted writable data, restart, verify persisted account, recovered stale runs, health and rejection of two-machine inventory.
- [ ] Record Fly-only checks in docs/HOSTED.md. BW-036 integrates the results into docs/OPERATIONS.md.
- [ ] Pass [checks D + L](#acceptance-commands).

#### Release verification and recovery drill

<a id="bw-036"></a>

##### BW-036 · Verify public journey and rehearse rollback and restore

**operations** · test · M · **Depends on** BW-022, BW-032, BW-033, BW-034, BW-035

**Source** LIVE-01, inferred Observability and operations

1. **Operations** — Record the approved release SHA, prior deployment and monitor configuration. Execute a synthetic demo and authenticated add, retrieve the stored result and clean up the fixture.
2. **Recovery** — Rehearse both rollbacks and restore both stores to isolated destinations. Compare counts and one owned report, then record timing, alerts and evidence.

- **Docs** — Modify `docs/OPERATIONS.md` (from BW-032)
- **Integration checks** — Create `tests/public_smoke.mjs`, `tests/restore_check.sh`

**Acceptance**

- [ ] Public outage triage starts in parallel. Verify a public demo and the hosted WAT add flow. Require 200 on /healthz and /readyz, a stored report with return value 4, then clean up only synthetic data.
- [ ] Monitor public availability, readiness, policy errors, persistence failures and stuck runs. Alert after three consecutive one-minute failures. Use owner-approved synthetic data for demo, authenticated run, retrieval and cleanup. Record deployed SHA and rollback target.
- [ ] Restore Neon and SQLite backups to disposable targets, reconcile row counts and test rollback of the previous image and Vercel deployment. Record timings. Treat unverified provider actions as open.
- [ ] Pass [checks D + U](#acceptance-commands).

### Deferred · Unscheduled

These are separate opt-in capabilities from SHIP_REPORT.md:82–86. Keep them outside the release dependency chain. Roll out hosted options behind independent flags, and discover live cancellation from the server.

#### Hosted schema and feature gates

<a id="bw-037"></a>

##### BW-037 · Prepare opt-in hosted identity, email and billing storage

**web-api** · feature · L · **Depends on** BW-013, BW-015, BW-019, BW-023

**Source** DEF-02, DEF-03, DEF-04

1. **Neon** — Apply additive migration 003 and update fresh installs. Include expiring OAuth state, revocable sessions, verified destinations, outbox leases, customer references and event uniqueness.
2. **Hosted API** — Add independent disabled flags and minimal capability responses. Exercise mixed-version readers, account deletion and migration replay before enabling any option.

- **Neon** — Create `web/db/migrations/003_hosted_options.sql` · Modify `web/db/schema.sql`
- **Web** — Modify `web/.env.example`
- **Next API** — Create `web/tests/api/options-schema.test.mjs` · Modify `web/app/v1/me/route.ts`
- **Docs** — Modify `docs/openapi.yaml`

**Acceptance**

- [ ] Add nullable owner links by immutable provider subject, hashed session tokens with expiry, verified email records, deduplicated notification outbox, customer/subscription IDs and unique webhook IDs. Use account FKs and deletion cleanup. Separate feature flags default off. No SQLite changes.
- [ ] Replay migration twice on fresh and populated databases. Verify existing API keys and tenant isolation, no duplicate provider links and safe account deletion. Disable flags before rollback and retain additive schema.
- [ ] Pass [checks S + W + A](#acceptance-commands).

#### Owner sign-in and recovery

<a id="bw-038"></a>

##### BW-038 · Add opt-in GitHub OAuth sign-in and account recovery

**web-api** · feature · L · **Depends on** BW-021, BW-023, BW-037

**Source** DEF-02, inferred Auth and account recovery

1. **Identity** — Use GitHub as the proposed provider. Bind authorization state and PKCE to the initiating browser, consume state once and verify identity server-side. Require consent from an authenticated owner to link.
2. **Sessions** — Finish registration with one same-origin POST, return a first key once and issue revocable cookies. Apply write-origin checks to every cookie-authenticated mutation, retain last-key protection and support recovery through a linked session.

- **Next API** — Create `web/app/v1/auth/github/route.ts`, `web/app/v1/auth/github/callback/route.ts`, `web/app/v1/auth/logout/route.ts`, `web/lib/session.ts`, `web/tests/api/oauth.test.mjs` · Modify `web/lib/api.ts`, `web/app/v1/me/route.ts`, `web/app/v1/keys/route.ts`, `web/app/v1/keys/[id]/route.ts`, `web/lib/db.ts`, `web/app/v1/runs/route.ts`, `web/app/v1/runs/[id]/kill/route.ts`
- **Web** — Modify `web/package.json`, `web/package-lock.json`, `web/.env.example`
- **Docs** — Modify `docs/openapi.yaml`

**Acceptance**

- [ ] Only allow new identities with verified email. Exchange OAuth grants server-side, bind callback to its origin, store a hashed one-use state with expiry. Revoke the session on logout and account deletion.
- [ ] Use maintained OAuth client with state and PKCE, verified GitHub address and immutable subject. Link existing accounts only with their authenticated consent. No email-only linking. Complete new registration via one authenticated POST that creates the account and returns its first key once. Never place keys in redirects. Use server-side revocable 24h sessions, secure HttpOnly SameSite cookies and same-origin checks for writes. Bearer remains supported and takes precedence.
- [ ] Test mocked callback, replay, missing state, unverified email, ownership mismatch, logout, expiry, session-based key recovery and flag-off behavior.
- [ ] Pass [checks S + W + A](#acceptance-commands).

#### Transactional email

<a id="bw-039"></a>

##### BW-039 · Deliver transactional mail to verified destinations

**web-api** · feature · L · **Depends on** BW-033, BW-037, BW-038

**Source** DEF-03

1. **Neon and API** — Add transactional event capture in migration 004 for verified welcome, link and key changes. Store event IDs and recipient references without credentials.
2. **Mail worker** — Schedule a protected drain, lease due events, recheck verified ownership before sending and record retry or dead-letter outcomes. Exercise the disabled path without provider calls.

- **Next API** — Create `web/lib/mail.ts`, `web/app/internal/mail/route.ts`, `web/tests/api/mail.test.mjs` · Modify `web/app/v1/auth/github/callback/route.ts` (from BW-038), `web/app/v1/keys/route.ts`, `web/app/v1/keys/[id]/route.ts`, `web/app/v1/accounts/route.ts`
- **Web** — Modify `web/vercel.json`, `web/.env.example`
- **Neon** — Create `web/db/migrations/004_notice_events.sql` · Modify `web/db/schema.sql`

**Acceptance**

- [ ] No notices to an unverified signup address. Reference verified recipients by ID in the outbox and avoid persisting raw authentication credentials. Apply the event migration after 003. Keep the outbox insert and corresponding account or key change in the same transaction.
- [ ] Queue welcome, link and key-change notices only for verified owners. Use Resend via server-only credentials and a protected scheduled outbox drain with idempotency, leases and five bounded retries. Never include tokens, reports, key material or raw provider errors.
- [ ] Use mock delivery and verify deduplication, retry, permanent failure alert, disabled mode, unauthorized drain, deletion cleanup and no delivery to unverified addresses.
- [ ] Pass [checks S + W + A](#acceptance-commands).

#### Hosted billing

<a id="bw-040"></a>

##### BW-040 · Add opt-in hosted subscription and invoice management

**web-api** · feature · L · **Depends on** BW-037, BW-038

**Source** DEF-04

1. **Billing API** — Gate hosted checkout and portal on the owner session, a server-configured test price and approved return destinations. Resolve customers from authenticated account IDs.
2. **Webhook** — Verify raw signed events, deduplicate transactionally and reconcile current provider state before changing access or deletion behavior. Keep execution limits unchanged.

- **Next API** — Create `web/app/v1/billing/checkout/route.ts`, `web/app/v1/billing/portal/route.ts`, `web/app/v1/billing/webhook/route.ts`, `web/app/v1/billing/route.ts`, `web/lib/billing.ts`, `web/tests/api/billing.test.mjs` · Modify `web/app/v1/me/route.ts`
- **Web** — Modify `web/package.json`, `web/package-lock.json`, `web/.env.example`
- **Docs** — Modify `docs/openapi.yaml`

**Acceptance**

- [ ] Use the configured test allowlist for return URLs. Missing price or provider settings disable checkout. Leave optional features off until signed off.
- [ ] Use Stripe test mode with one configured monthly price. Require a linked owner session. Map checkout and portal to the account server-side. Verify signatures against raw payload, deduplicate, reconcile current subscription state and expose invoices via portal. Preserve free execution limits. Require cancellation before deleting a subscribed account.
- [ ] Test checkout replay, invalid signature, duplicate and out-of-order events, isolation, failed payment, cancellation, account deletion and flags off. No live pricing or charges without approval.
- [ ] Pass [checks S + W + A](#acceptance-commands).

#### Hosted account controls

<a id="bw-041"></a>

##### BW-041 · Expose optional sign-in, verified email status and billing controls

**web** · feature · M · **Depends on** BW-030, BW-038, BW-039, BW-040

**Source** DEF-02, DEF-03, DEF-04, inferred Auth and account recovery

1. **Hosted API and client** — Deliver public sign-in availability before login and safe account-specific capability, verification and subscription state afterwards.
2. **Dashboard** — Add explicit link and recovery, one-time credential display, session logout and billing actions. Hide disabled controls and update user disclosures.

- **Web** — Create `web/tests/e2e/hosted-options.spec.ts` · Modify `web/app/dashboard/page.tsx`, `web/lib/dashboard-client.ts` (from BW-030), `web/app/privacy/page.tsx`, `web/app/terms/page.tsx`
- **Docs** — Modify `docs/HOSTED.md`
- **Next API** — Modify `web/app/v1/me/route.ts`

**Acceptance**

- [ ] Report enabled options and verified status through /v1/me for signed-in users. Display sign-in only behind the hosted sign-in flag.
- [ ] Expose each enabled capability for the same-origin hosted dashboard only. Add link, sign-in, session logout, one-time key copy, recovery, notice status, checkout, subscription state and invoice portal. Explain data use and retention.
- [ ] Test existing-key-only use, OAuth recovery, unauthorized linking, local-server mode, flag combinations, portal return and cancellation. Use sandbox integrations.
- [ ] Pass [checks S + W + A + B](#acceptance-commands).

#### Local live cancellation

<a id="bw-042"></a>

##### BW-042 · Add live cancellation for capable servers

**web** · feature · M · **Depends on** BW-021, BW-028, BW-030

**Source** DEF-05

1. **Dashboard client** — Use asynchronous submit only on capable servers. Tie polling to the current account and run, cancel stale work and handle throttling.
2. **Dashboard** — Offer kill on owned running rows, disable repeated requests and refetch on accepted or already-finished responses. Leave hosted execution synchronous.

- **Web** — Create `web/tests/e2e/live-kill.spec.ts` · Modify `web/app/dashboard/page.tsx`, `web/lib/dashboard-client.ts` (from BW-030)

**Acceptance**

- [ ] Send wait=false only when capabilities.live_kill is true. Show owned running rows, poll detail every two seconds with backoff on 429 and issue POST kill once. On 202 or a completion race refetch until terminal. Stop on logout, unmount or account switch.
- [ ] Test owner kill, completed-run 404, cross-account rejection, refresh and poll cleanup. No public wait=false or kill requests. Missing capability preserves synchronous behavior.
- [ ] Pass [checks S + W + A + B](#acceptance-commands).

#### Color themes

<a id="bw-043"></a>

##### BW-043 · Offer light, dark and system themes

**web** · feature · M · **Depends on** BW-028, BW-029, BW-030, BW-031, BW-041, BW-042

**Source** DEF-01

1. **Web shell** — Define semantic color tokens, pre-paint preference resolution and accessible controls. Persist dark, light or system selection and update browser metadata.
2. **Components** — Replace hardcoded chart, hero, dashboard and error colors. Check every mode on initial load, system change, keyboard use and reload.

- **Web** — Create `web/tests/e2e/theme.spec.ts` · Modify `web/app/layout.tsx`, `web/app/globals.css`, `web/app/components/Navbar.tsx`, `web/app/components/HeroSandbox.tsx`, `web/app/components/BenchmarkChart.tsx`, `web/app/dashboard/page.tsx`, `web/app/global-error.tsx` (from BW-031), `web/public/manifest.json`

**Acceptance**

- [ ] Include late dashboard controls in both themes. Run the optional API and browser suites together.
- [ ] Use CSS semantic tokens throughout. Keep dark default, persist explicit selection before paint and respect OS changes in System mode. Synchronize browser theme colors and preserve error readability.
- [ ] Test keyboard toggle, reload, system change, mobile, desktop and contrast across dashboard, docs, hero and errors. No hydration warning or flash.
- [ ] Pass [checks S + W + A + B](#acceptance-commands).

## Master ordered task list

Each line includes the accountable app, direct dependencies, file actions, decisive outcome and required checks. Use the linked task for the full checklist.

1. [BW-001](#bw-001) **Start one wall timer immediately before guest instantiation and carry it through completion** · boxwren · M · Depends on None · modify `crates/boxwren/src/run.rs`, `crates/boxwren/src/wasi.rs`, `crates/boxwren/src/interpreters.rs`, `crates/boxwren/tests/ship_core.rs`, `docs/ARCHITECTURE.md`, `docs/THREAT_MODEL.md` · Startup loops time out with fuel remaining. Entry receives only the remaining budget. Checks R + I.
2. [BW-002](#bw-002) **Bound the shared event journal before allocating and avoid a final full clone** · boxwren · M · Depends on None · create `crates/boxwren/src/journal.rs` · modify `crates/boxwren/src/lib.rs`, `crates/boxwren/src/run.rs`, `crates/boxwren/src/wasi.rs`, `crates/boxwren/tests/grants.rs` · At 1,024 events, 1 KiB per target and 64 KiB total, recording stops safely with one warning. Checks R.
3. [BW-003](#bw-003) **Record observable Preview 2 filesystem decisions in the same journal** · boxwren · L · Depends on BW-002 · create `crates/boxwren/src/wasi_p2_fs.rs`, `tests/guests-p2/src/fs.rs` · modify `crates/boxwren/src/wasi.rs`, `crates/boxwren/tests/grants.rs`, `tests/guests-p2/Cargo.toml`, `docs/ARCHITECTURE.md` · Read, write, traversal and two-path decisions agree with actual host results. Checks F + R.
4. [BW-004](#bw-004) **Evict least recently used compiled modules under count and input-byte budgets** · boxwren · M · Depends on None · modify `crates/boxwren/src/engine.rs`, `crates/boxwren/tests/ship_core.rs`, `docs/ARCHITECTURE.md` · Concurrent hits reuse compilation results. Both limits hold and evicted modules still execute. Checks R.
5. [BW-005](#bw-005) **Exercise isolation, bounded journals and interruption across guest types** · boxwren · M · Depends on BW-001, BW-002, BW-003, BW-004 · create `tests/guests/src/start_loop.wat` · modify `crates/boxwren/tests/fuzz_smoke.rs`, `crates/boxwren/tests/ship_core.rs`, `crates/boxwren/tests/grants.rs` · No cross-run interruption, panic or oversized report in short and extended runs. Checks R + I + Z.
6. [BW-006](#bw-006) **Pass one kill handle through both script runners** · boxwren-cli · M · Depends on BW-001 · modify `crates/boxwren/src/interpreters.rs`, `crates/boxwren-cli/src/main.rs`, `crates/boxwren-cli/tests/cli.rs` · SIGINT produces killed and exit 1 in both languages. Normal and feature-off runs pass. Checks R + I.
7. [BW-007](#bw-007) **Unify script grant validation, WASI setup and journaling** · boxwren · L · Depends on BW-002, BW-006 · modify `crates/boxwren/src/interpreters.rs`, `crates/boxwren/src/wasi.rs`, `crates/boxwren-cli/src/main.rs`, `crates/boxwren-cli/tests/cli.rs`, `guests/interpreters/README.md` · Script tests verify grant parity, observable denials and cleanup on errors. Checks R + I.
8. [BW-008](#bw-008) **Ship both interpreters in the published Rust crate** · boxwren · M · Depends on BW-007 · create `crates/boxwren/guests/micropython-wasi.wasm`, `crates/boxwren/guests/qjs-wasi.wasm`, `tests/package_consumer.py` · modify `crates/boxwren/Cargo.toml`, `crates/boxwren/src/interpreters.rs`, `guests/interpreters/README.md`, `guests/interpreters/micropython-wasi.wasm`, `guests/interpreters/qjs-wasi.wasm` · Both interpreter examples run from the unpacked crate and default builds still work. Checks R + I + P.
9. [BW-009](#bw-009) **Publish C declarations and exercise native ownership from Go and C** · boxwren-ffi · M · Depends on BW-006 · create `crates/boxwren-ffi/include/boxwren.h`, `crates/boxwren-ffi/tests/consumer.c` · modify `bindings/go/boxwren.go`, `bindings/go/boxwren_test.go`, `bindings/go/README.md`, `crates/boxwren-ffi/src/lib.rs` · C and Go agree on signatures and pass ownership, rejection and cancellation tests. Checks R + G + C.
10. [BW-010](#bw-010) **Check the public Python module, GIL release and report compatibility** · boxwren-py · M · Depends on BW-005, BW-007, BW-008 · create `crates/boxwren-py/tests/test_consumer.py` · modify `crates/boxwren-py/README.md`, `README.md` · Both Python versions import the wheel, return 4 and cancel without blocking sibling work. Checks R + Y + T.
11. [BW-011](#bw-011) **Make lint and test typechecking reproducible before backend work** · web · M · Depends on None · create `web/tsconfig.tests.json`, `web/eslint.config.mjs`, `web/tests/api/smoke.test.mjs`, `web/tests/api/harness.mjs` · modify `web/package.json`, `web/package-lock.json`, `web/tsconfig.json` · Clean Node 22 build, lint, test typecheck, startup failure and health smoke are reproducible. Checks W + A.
12. [BW-012](#bw-012) **Make SQLite account operations and last-key removal atomic** · boxwren-server · M · Depends on None · modify `crates/boxwren-server/src/db.rs`, `crates/boxwren-server/src/main.rs` · Two revokes return one success and one last-key refusal. Failed writes leave no partial account. Checks R.
13. [BW-013](#bw-013) **Serialize all Neon key mutations per account** · web-api · M · Depends on BW-011 · create `web/db/migrations/001_key_mutations.sql`, `web/tests/api/key-race.test.mjs` · modify `web/db/schema.sql`, `web/app/v1/keys/[id]/route.ts`, `web/app/v1/keys/route.ts`, `web/app/v1/me/route.ts` · Migration replays cleanly. Concurrent mutations leave one usable key for a surviving account. Checks W + A.
14. [BW-014](#bw-014) **Validate run bodies and normalize resource limits before policy or execution** · web-api · M · Depends on BW-011 · create `web/lib/validation.ts`, `web/tests/api/run.test.mjs` · modify `web/lib/hosted-command.ts`, `web/lib/run.ts`, `web/app/v1/runs/route.ts`, `web/lib/run.test.ts` · Malformed input returns 400 before execution. Fractions cannot produce zero or inject grants. Checks W + A.
15. [BW-015](#bw-015) **Validate account and key input and normalize safe HTTP failures** · web-api · M · Depends on BW-013, BW-014 · create `web/tests/api/errors.test.mjs` · modify `web/lib/validation.ts`, `web/lib/email.ts`, `web/lib/api.ts`, `web/app/v1/accounts/route.ts`, `web/app/v1/keys/route.ts`, `web/app/v1/keys/[id]/route.ts`, `web/app/v1/me/route.ts`, `web/app/v1/runs/route.ts`, `web/app/v1/runs/[id]/route.ts`, `web/app/v1/runs/[id]/kill/route.ts`, `web/lib/email.test.ts`, `web/lib/run.ts` · Invalid fields yield safe 400s. Database and process errors never disclose internals. Checks W + A.
16. [BW-016](#bw-016) **Match account validation and safe error responses in Axum** · boxwren-server · M · Depends on BW-012 · create `crates/boxwren-server/src/validation.rs`, `crates/boxwren-server/src/errors.rs` · modify `crates/boxwren-server/src/main.rs` · Both hosts accept identical email and key boundaries and hide disk failures. Checks R.
17. [BW-017](#bw-017) **Restrict non-loopback enrollment and grant authority** · boxwren-server · L · Depends on BW-016 · create `crates/boxwren-server/src/access.rs` · modify `crates/boxwren-server/src/main.rs`, `crates/boxwren-server/src/policy.rs`, `docs/HOSTED.md`, `docs/THREAT_MODEL.md` · Exposed hosts refuse unauthorized enrollment and all grants. Loopback tests preserve trusted behavior. Checks R.
18. [BW-018](#bw-018) **Make run insertion, concurrency, completion and cleanup reliable** · boxwren-server · L · Depends on BW-012, BW-016 · create `crates/boxwren-server/src/execution.rs` · modify `crates/boxwren-server/src/main.rs`, `crates/boxwren-server/src/db.rs` · Disconnects, panics, restart and failed writes leave no leaked slot or kill handle. Checks R.
19. [BW-019](#bw-019) **Bound CLI process output and prune expired rate buckets** · web-api · M · Depends on BW-013, BW-014, BW-015 · create `web/db/migrations/002_rate_retention.sql`, `web/lib/process.test.ts`, `web/tests/api/rate.test.mjs` · modify `web/lib/cli.ts`, `web/lib/demo.ts`, `web/lib/run.ts`, `web/lib/api.ts`, `web/db/schema.sql` · At most four children run per instance. Overflow and timeout clean up and current counters survive. Checks W + A.
20. [BW-020](#bw-020) **Bound Keywarden calls on both hosts and reject unavailable policy safely** · services · M · Depends on BW-014, BW-015, BW-016, BW-017, BW-018, BW-019 · create `web/lib/policy.ts`, `web/tests/api/policy.test.mjs` · modify `crates/boxwren-server/src/policy.rs`, `crates/boxwren-server/src/main.rs`, `web/app/v1/runs/route.ts`, `docs/INTEGRATIONS.md`, `web/lib/run.ts` · Both hosts distinguish 403 from 503 within budget and never persist a denied run. Checks R + W + A.
21. [BW-021](#bw-021) **Expose active credential identity and live-run capability on both services** · services · M · Depends on BW-012, BW-013, BW-015, BW-016, BW-018 · create `web/tests/api/me.test.mjs` · modify `crates/boxwren-server/src/db.rs`, `crates/boxwren-server/src/main.rs`, `web/lib/api.ts`, `web/app/v1/me/route.ts`, `docs/HOSTED.md`, `web/app/v1/keys/route.ts`, `web/lib/db.ts` · Identity is safe and tenant-specific. Only Axum advertises live cancellation. Checks R + W + A.
22. [BW-022](#bw-022) **Separate readiness from liveness and instrument both hosts** · services · M · Depends on BW-018, BW-019, BW-020 · create `web/app/readyz/route.ts`, `web/lib/telemetry.ts`, `web/tests/api/readiness.test.mjs` · modify `crates/boxwren-server/src/main.rs`, `crates/boxwren-server/src/db.rs`, `web/lib/cli.ts`, `web/lib/run.ts`, `web/app/v1/runs/route.ts`, `web/next.config.mjs`, `crates/boxwren-server/src/policy.rs`, `web/lib/policy.ts` · Breaking one dependency yields readiness 503 while liveness stays 200. Checks R + W + A.
23. [BW-023](#bw-023) **Reconcile the common OpenAPI contract and test both HTTP implementations** · services · M · Depends on BW-013, BW-014, BW-015, BW-016, BW-017, BW-018, BW-019, BW-020, BW-021, BW-022 · create `web/tests/api/contract.test.mjs` · modify `docs/openapi.yaml`, `docs/HOSTED.md`, `web/tests/api/harness.mjs`, `web/package.json`, `web/package-lock.json` · Spec validation and shared contract cases pass against both services. Checks R + W + A.
24. [BW-024](#bw-024) **Verify release binaries and trace run, demo and readiness handlers** · web · M · Depends on BW-011, BW-019, BW-022 · create `web/scripts/cli-assets.json`, `web/tests/api/bundle.test.mjs` · modify `web/scripts/fetch-boxwren.mjs`, `web/next.config.mjs`, `web/lib/cli.ts` · Tampered and unsupported assets fail closed. Production run, demo and readiness find the binary. Checks S + W + A.
25. [BW-025](#bw-025) **Return controlled demo errors and bind actions to scenarios** · web-api · M · Depends on BW-015, BW-019, BW-023, BW-024 · create `web/tests/api/demo.test.mjs` · modify `web/app/v1/demo/route.ts`, `web/lib/demo.ts`, `web/lib/validation.ts`, `web/lib/demo.test.ts`, `web/tests/api/contract.test.mjs`, `docs/openapi.yaml` · Null and numeric requests return 400. All four guests and loop cancellation produce matching reports. Checks S + W + A.
26. [BW-026](#bw-026) **Replace unsupported quickstarts with tested public API examples** · web · M · Depends on BW-008, BW-009, BW-010, BW-011 · create `web/lib/examples.ts`, `tests/check_examples.py` · modify `web/app/components/InstallTabs.tsx`, `web/app/components/BentoFeatures.tsx`, `web/app/page.tsx`, `README.md`, `bindings/go/README.md`, `crates/boxwren-py/README.md` · Every advertised command runs with its stated prerequisites and the add examples return 4. Checks P + G + Y + X + W.
27. [BW-027](#bw-027) **Publish reproducible warm, cold and Docker commands** · web · S · Depends on BW-011 · create `tests/guests/clean.wat` · modify `web/app/components/BenchmarkChart.tsx`, `web/app/page.tsx`, `docs/BENCHMARKS.md` · All three commands run and every chart value has a documented measurement. Checks M + W.
28. [BW-028](#bw-028) **Add production browser and accessibility coverage** · web · M · Depends on BW-011, BW-023, BW-024, BW-025 · create `web/playwright.config.ts`, `web/tests/e2e/base.spec.ts`, `web/tests/e2e/fixtures.ts` · modify `web/package.json`, `web/package-lock.json` · Home and dashboard pass keyboard, mobile and accessibility checks without leaked state. Checks S + W + B.
29. [BW-029](#bw-029) **Make hero actions and displayed payloads match real execution** · web · S · Depends on BW-025, BW-028 · create `web/tests/e2e/hero.spec.ts` · modify `web/app/components/HeroSandbox.tsx` · The selected sample, action and rendered JSON agree after retries and cancellation. Checks S + W + B.
30. [BW-030](#bw-030) **Validate dashboard credentials and recover failed actions** · web · L · Depends on BW-021, BW-023, BW-028 · create `web/lib/dashboard-client.ts`, `web/tests/e2e/dashboard.spec.ts` · modify `web/app/dashboard/page.tsx`, `web/app/privacy/page.tsx` · Bad paste preserves the current account. Key rotation, tab sign-out and reordered reports work. Checks S + W + B.
31. [BW-031](#bw-031) **Add safe root render recovery** · web · S · Depends on BW-028 · create `web/app/global-error.tsx`, `web/tests/e2e/errors.spec.ts` · modify `web/app/error.tsx`, `web/app/globals.css` · Root and route errors recover without exposing the thrown message. Checks S + W + B.
32. [BW-032](#bw-032) **Diagnose and restore the disabled public origin using the last known-good deployment** · operations · M · Depends on None · create `docs/OPERATIONS.md` · modify `docs/HOSTED.md` · All three public URLs return 200 and health returns ok. A provider block keeps the task open. Checks D + O.
33. [BW-033](#bw-033) **Fail closed for missing and non-main deployment refs** · delivery · M · Depends on BW-011 · create `web/scripts/check-deploy-ref.mjs`, `web/lib/deploy-ref.test.ts` · modify `web/vercel.json`, `README.md` · Only an unambiguous main push produces exit 1 for the ignore command. Checks W.
34. [BW-034](#bw-034) **Gate every publisher on the same validated commit** · delivery · L · Depends on BW-005, BW-008, BW-009, BW-010, BW-023, BW-024, BW-025, BW-026, BW-027, BW-028, BW-029, BW-030, BW-031, BW-033 · create `tests/release_checks.py` · modify `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `.github/workflows/python-wheels.yml`, `README.md`, `docs/HOSTED.md` · No failed, untested or mismatched SHA can publish or replace a tag. Dry runs cover all publishers. Checks F + R + I + Z + P + G + C + Y + T + X + M + W + A + B + H + Q + J.
35. [BW-035](#bw-035) **Configure single-machine Fly health and persistent data checks** · operations · M · Depends on BW-017, BW-022 · create `tests/check_fly.sh` · modify `fly.toml`, `Dockerfile.server`, `docs/HOSTED.md` · Health is checked, the restart retains state and a second machine blocks rollout. Checks D + L.
36. [BW-036](#bw-036) **Verify public journey and rehearse rollback and restore** · operations · M · Depends on BW-022, BW-032, BW-033, BW-034, BW-035 · create `tests/public_smoke.mjs`, `tests/restore_check.sh` · modify `docs/OPERATIONS.md` · Public probes, synthetic execution, isolated restores and both rollback rehearsals pass. Checks D + U.
37. [BW-037](#bw-037) **Prepare opt-in hosted identity, email and billing storage** · web-api · L · Depends on BW-013, BW-015, BW-019, BW-023 · create `web/db/migrations/003_hosted_options.sql`, `web/tests/api/options-schema.test.mjs` · modify `web/db/schema.sql`, `web/.env.example`, `web/app/v1/me/route.ts`, `docs/openapi.yaml` · Existing bearer clients survive upgrade, duplicate subjects fail and all options default off. Checks S + W + A.
38. [BW-038](#bw-038) **Add opt-in GitHub OAuth sign-in and account recovery** · web-api · L · Depends on BW-021, BW-023, BW-037 · create `web/app/v1/auth/github/route.ts`, `web/app/v1/auth/github/callback/route.ts`, `web/app/v1/auth/logout/route.ts`, `web/lib/session.ts`, `web/tests/api/oauth.test.mjs` · modify `web/lib/api.ts`, `web/app/v1/me/route.ts`, `web/app/v1/keys/route.ts`, `web/package.json`, `web/package-lock.json`, `docs/openapi.yaml`, `web/.env.example`, `web/app/v1/keys/[id]/route.ts`, `web/lib/db.ts`, `web/app/v1/runs/route.ts`, `web/app/v1/runs/[id]/kill/route.ts` · Replay, implicit linking and cross-origin writes fail. Linked owners can recover and log out. Checks S + W + A.
39. [BW-039](#bw-039) **Deliver transactional mail to verified destinations** · web-api · L · Depends on BW-033, BW-037, BW-038 · create `web/lib/mail.ts`, `web/app/internal/mail/route.ts`, `web/tests/api/mail.test.mjs`, `web/db/migrations/004_notice_events.sql` · modify `web/app/v1/auth/github/callback/route.ts`, `web/app/v1/keys/route.ts`, `web/app/v1/keys/[id]/route.ts`, `web/vercel.json`, `web/.env.example`, `web/app/v1/accounts/route.ts`, `web/db/schema.sql` · Only verified owners receive one notification per event. Exhausted retries alert without leaking data. Checks S + W + A.
40. [BW-040](#bw-040) **Add opt-in hosted subscription and invoice management** · web-api · L · Depends on BW-037, BW-038 · create `web/app/v1/billing/checkout/route.ts`, `web/app/v1/billing/portal/route.ts`, `web/app/v1/billing/webhook/route.ts`, `web/app/v1/billing/route.ts`, `web/lib/billing.ts`, `web/tests/api/billing.test.mjs` · modify `web/package.json`, `web/package-lock.json`, `web/.env.example`, `web/app/v1/me/route.ts`, `docs/openapi.yaml` · Sandbox checkout, invoices and cancellation work. Duplicate or out-of-order events cannot corrupt state. Checks S + W + A.
41. [BW-041](#bw-041) **Expose optional sign-in, verified email status and billing controls** · web · M · Depends on BW-030, BW-038, BW-039, BW-040 · create `web/tests/e2e/hosted-options.spec.ts` · modify `web/app/dashboard/page.tsx`, `web/lib/dashboard-client.ts`, `web/app/privacy/page.tsx`, `web/app/terms/page.tsx`, `docs/HOSTED.md`, `web/app/v1/me/route.ts` · Key-only, local and opt-in flows pass in the browser with no real provider actions. Checks S + W + A + B.
42. [BW-042](#bw-042) **Add live cancellation for capable servers** · web · M · Depends on BW-021, BW-028, BW-030 · create `web/tests/e2e/live-kill.spec.ts` · modify `web/app/dashboard/page.tsx`, `web/lib/dashboard-client.ts` · Local cancellation reaches a terminal report and hosted sessions never submit a kill. Checks S + W + A + B.
43. [BW-043](#bw-043) **Offer light, dark and system themes** · web · M · Depends on BW-028, BW-029, BW-030, BW-031, BW-041, BW-042 · create `web/tests/e2e/theme.spec.ts` · modify `web/app/layout.tsx`, `web/app/globals.css`, `web/app/components/Navbar.tsx`, `web/app/components/HeroSandbox.tsx`, `web/app/components/BenchmarkChart.tsx`, `web/app/dashboard/page.tsx`, `web/app/global-error.tsx`, `web/public/manifest.json` · All views remain legible without hydration mismatch, visible flash or contrast failures. Checks S + W + A + B.

## Parallelizable tracks

Start **BW-001, BW-002, BW-004, BW-011, BW-012 and BW-032** immediately. Assign one reviewer to merge changes in the same file. BW-001 and BW-002 both touch the run and WASI code, so sequence their merges and rerun the combined tests. Each task’s dependency list controls when it can finish.

| Track | Work that can proceed together | Synchronization |
| --- | --- | --- |
| Runtime | BW-001 deadline, BW-002 journal, BW-004 cache | BW-003 follows the journal. BW-005 exercises all four changes together. |
| SDKs | BW-006 follows the deadline. Split BW-007 and BW-009 after signal handling. | Package through BW-008 before testing the Python consumer in BW-010. BW-026 consumes all three distributions. |
| Persistence | BW-012 SQLite can start alongside BW-011. Split BW-013 Neon and BW-014 input validation when web tooling lands. | Merge shared validation through BW-015. Serialize schema edits and run migrations in numeric order before changing callers. |
| Service work | BW-017 and BW-018 follow BW-016. BW-019 runs alongside them. BW-021 can proceed while BW-020 is being reviewed. | Coordinate edits to the Axum router and web run route. Merge readiness logging after policy. BW-023 freezes the common HTTP contract. |
| Web | BW-027 and BW-033 can follow tooling. BW-024 can run alongside BW-023 once readiness exists. BW-026 can run alongside demo work. | BW-025 joins contract and binary work. Split BW-029, BW-030 and BW-031 after BW-028. Merge shared page and lockfile edits once. |
| Operations | BW-032 starts on day one. BW-035 can progress after access policy and readiness. | BW-034 validates a single SHA. BW-036 requires verified recovery, release and Fly evidence. Coordinate changes to the hosting guide. |
| Deferred | BW-042 can proceed independently of hosted features after the base dashboard. Split BW-039 and BW-040 after identity. | Merge database and package-lock edits sequentially. BW-041 consumes hosted capabilities. Run BW-043 last to cover all controls. |

## Assumptions, spot-check corrections and risks

### Baseline and corrections

- The requested `docs/status/MONOREPO_STATUS_REPORT.md` and `docs/status/monorepo-status.json` are absent. The paired [audit](PROJECT_STATUS_REPORT.md) and [feature inventory](project-status.json) are the available sources. The scope is the 22 broken, partial or pending rows plus the ten inferred areas at `docs/status/PROJECT_STATUS_REPORT.md:387-396`. The 60 completed rows and unknown OPS-01 are outside the count. Operational checks address related uncertainty. No audit file was edited.
- The code spot-check supports retaining the open classifications. The scheduling correction is to move shared prerequisites earlier. For example, BW-021 provides capability discovery in Phase 3 while the dashboard action remains deferred in BW-042. The project has no separate mobile or extension app in the tracked tree. Narrow-view browser coverage belongs to the web app.
- The timer gap is guest instantiation, including Wasm start functions, with compilation excluded. See `crates/boxwren/src/run.rs:154-188,235-261` and `crates/boxwren/src/wasi.rs:95-130,171-183`. BW-001 must also correct the timing description at `docs/THREAT_MODEL.md:36`.
- The script handler owns a different handle from both runners at `crates/boxwren-cli/src/main.rs:195-207`, `crates/boxwren/src/interpreters.rs:40,58` and `crates/boxwren/src/run.rs:68-70`. Preview 1 has no connect import and libc can reject a path before a host call (`docs/THREAT_MODEL.md:40-43`). Journal only observed host decisions and disclose unsupported operations.
- The audit’s V6 SQLite sequence observed two counts of two, then two successful deletions leaving zero keys. HTTP concurrency and Neon need new tests. Separate checks and writes remain visible at `crates/boxwren-server/src/main.rs:303-313` and `web/app/v1/keys/[id]/route.ts:16-26`. The hosted fractions and trim faults remain at `web/lib/hosted-command.ts:25,59-61` and `web/app/v1/demo/route.ts:14-21`.
- `web/next.config.mjs:4-6` explicitly traces only runs. Production omission for demo is unproven until the isolated bundle check. The empty ref currently builds (`web/vercel.json:2`). The Fly minimum does not enforce a maximum and no HTTP check is declared (`fly.toml:14-23`).
- The audit’s V11 recorded HTTP 402 and DEPLOYMENT_DISABLED for the public origin. This is a time-bound observation. The local handler returns ok (`web/app/healthz/route.ts:1-5`). Recheck before intervention. Provider cause, account access, current rollout and backup integrity remain unverified. A healthy origin at triage closes recovery only with recorded evidence.

### Decisions and risks

- This deliverable implements the planning request only. All file instructions and verification commands in this plan describe future work. No implementation, install, external publication, provider change or Verk import is implied. No product acceptance gate is marked passed.
- Estimates include review and local tests. Proposed bounds, four worker slots, event and cache budgets, session duration, retry counts and alert thresholds are starting policies for load tests. Source-byte accounting cannot bound native code memory. Process-local quotas do not provide a distributed concurrency ceiling. Measure resident memory, tail latency and dropped events before widening limits.
- Keep existing bearer credentials account-wide until revoked. Enforce server-side admission independently of Keywarden. Exposed self-host registration becomes operator-controlled, so provision enrollment credentials out of band before rollout. Restrict operator access and back up SQLite first. An installation without a verified recovery mechanism must document loss of the final usable secret.
- Apply additive database changes to a disposable copy and compare fresh and migrated schemas. Back up before rollout, apply schema before handlers and release consumers last. On failure disable new flags and revert clients and handlers before considering database changes. Retain additive structures until old and new writers have drained. Never test restore against the source database.
- GitHub OAuth is the proposed alternative to a password system. Resend and Stripe test mode are planning choices. Hosted identity, email and billing require separate opt-in, provider credentials and review of consent, retention, provider terms and pricing. Do not activate real delivery, recurring charges or paid services through this plan. No billing entitlement changes are specified.
- Live kill requires a trusted Axum endpoint, allowed browser origin and authenticated ownership. Hosted execution stays synchronous. Maintain main-only deployment policy and collect actual provider settings separately. Where a provider cannot stage production automatically, hold promotion behind a protected manual release of the validated SHA.
- Treat unavailable tools, unverified release digests, missing isolated databases, absent provider access or unapproved synthetic data as blocked checks. Retain the last verified release until evidence is available. Keep test identities, keys, raw reports and database URLs out of build logs and runbooks.
