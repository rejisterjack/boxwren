# Boxwren

Local-first sandbox for untrusted WebAssembly. Boxwren runs a WASI module inside Wasmtime with fuel, memory and time limits plus explicit filesystem, network and environment permissions, a per-run kill switch, and a stable execution report.

[Get started](#install) · [Contribute](CONTRIBUTING.md) · [Get help](SUPPORT.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md)

Boxwren contains execution. [Keywarden](https://github.com/rejisterjack/keywarden) decides whether a tool may be called. [Undoom](https://github.com/rejisterjack/undoom) records and replays failures.

**Local-first is the default.** Embed the crate or CLI where the agent already runs. An optional hosted stack — `boxwren-server` accounts/API keys/runs, plus the Next.js dashboard under `web/app/dashboard` — is documented in [docs/HOSTED.md](docs/HOSTED.md) and described by [docs/openapi.yaml](docs/openapi.yaml).

The sandbox guest is WebAssembly. Agent frameworks compile or supply a module. The CLI default `interpreters` feature also accepts Python or JavaScript source and runs it inside bundled MicroPython and QuickJS WASI modules, under the same limits. Those guests are not a host CPython or V8.

## Install

The library is the crates.io package. The `boxwren` binary is published as a GitHub Release.

```bash
cargo add boxwren
```

From a checkout:

```bash
cargo build -p boxwren-cli --release
./target/release/boxwren demo
```

Guests need the `wasm32-wasip1` and `wasm32-wasip2` targets (`rustup target add`).

## Library

Reuse one engine. Each run gets its own store, fuel budget, memory cap, and deadline.

```rust
use std::time::Duration;

use boxwren::{Engine, Entry, Grants, Limits, RunRequest};

let engine = Engine::new()?;
let mut limits = Limits::default();
limits.wall_time = Duration::from_secs(2);
let report = engine.execute(RunRequest {
    wasm: std::fs::read("guest.wasm")?,
    entry: Entry::Command { args: vec!["guest".into()] },
    limits,
    grants: Grants::default(),
    args: Vec::new(),
})?;
println!("{}", report.to_json());
```

`KillHandle::kill`, from another thread, stops that run. A wall-clock deadline that expires on its own is `timed_out`, not `killed`.

Defaults: 1_000_000_000 fuel (an instruction count, not milliseconds), 32 MiB of memory, 2 seconds of wall time, 1 MiB of captured stdout and of stderr, 32 MiB maximum module size, no directories, no network, and no environment variables.

## CLI

```bash
boxwren run guest.wasm --report json
boxwren run guest.wasm --allow-dir ./data:/data:ro --allow-net 127.0.0.1:9 --allow-env API_TOKEN
boxwren run guest.wasm --allow-net example.com:443
boxwren run guest.wasm --fuel 1000000 --memory 16MiB --timeout 500ms
boxwren demo
boxwren run guest.wasm --report json > report.json
boxwren export-undoom report.json -o .undoom/from-boxwren.json
```

`--allow-dir` is `host:guest`, `host:guest:ro`, or `host:guest:rw`. The split is the last colon. The default mode is read-only. `--allow-net` is an IP, `ip:port`, hostname, or `hostname:port`. Hostname grants turn on WASI name lookup for that run. `--allow-env NAME` copies a host variable, and `NAME=VALUE` sets one explicitly. A missing directory or an unknown variable fails before the guest starts.

Ctrl-C fires the kill handle. The process prints the report and exits 0 when the status is `success`, 1 when the guest was stopped or trapped, and 2 when the request itself was invalid.

`boxwren demo` runs three embedded guests: a read of `/etc/passwd`, a connect to `127.0.0.1:1`, and a memory grow past the cap. It exits non-zero if any of those is allowed. The secret guest calls `path_open` directly so the report names the path. Preview 1 `std::fs` often returns before the host call when no preopen matches.

## Report

Schema version 1, JSON. Fields: `status`, `exit_code`, `return_value`, `duration_ms`, `fuel_used`, `peak_memory`, `stdout`, `stderr`, truncation flags, `events`, and `warnings`. An event is `filesystem`, `network`, or `env`, plus the target and `allowed` or `denied`.

Statuses: `success`, `fuel_exhausted`, `memory_limited`, `timed_out`, `killed`, `trapped`, `rejected`.

A grant of `/` or of the home directory is allowed and named in `warnings`. Rewriting that grant is a policy decision and belongs to Keywarden.

## Limits of the sandbox

Wasm plus these capabilities stops the guest from reading host memory, walking out of a preopen, opening the network, inheriting environment secrets, or running past the fuel, memory, and wall-clock limits when those limits and the kill switch are left on.

It does not stop a bug in Wasmtime or Boxwren, a Spectre-class side channel, a grant pointed at `~/.ssh`, or anything the host process can already do outside the sandbox. Compilation of a module is not interruptible; the module size cap is the mitigation. Software fault isolation is not a virtual machine. See [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Python and Go

A cold `boxwren` process is about 6 ms on the machine in [docs/BENCHMARKS.md](docs/BENCHMARKS.md). An agent loop that starts a process per snippet should call the library in-process instead.

Python (`pip install boxwren-py`, then `import boxwren_py`):

```python
import boxwren_py

engine = boxwren_py.Engine()
kill = engine.kill_handle()
report = engine.execute(open("guest.wasm", "rb").read(), entry="_start")
```

From a checkout: `pip install maturin && maturin develop` in `crates/boxwren-py`, or:

```bash
cargo build -p boxwren-py --release
cp target/release/libboxwren_py.dylib boxwren_py.so   # .so on Linux
PYTHONPATH=. python3 -c 'import boxwren_py; print(boxwren_py.Engine())'
```

Go (from a source checkout): the package wraps the C ABI in `crates/boxwren-ffi`, not a second sandbox. `cargo build -p boxwren-ffi --release`, then `go test` in `bindings/go`. Grants use the same strings as the CLI. `Engine.KillHandle()` and `ExecuteWith(wasm, request, kill)` stop one run from any goroutine.

## Hosted

The public site serves `/v1` from the Next.js app. Neon stores accounts and reports. Runs are synchronous and deny filesystem, network, and environment grants. A live kill is the local server:

```bash
cargo run -p boxwren-server -- --listen 127.0.0.1:8787 --db /tmp/boxwren.sqlite
```

Leave `NEXT_PUBLIC_BOXWREN_API_URL` empty on the public site. Set it when a dashboard should call that local server. Details: [docs/HOSTED.md](docs/HOSTED.md). OpenAPI: [docs/openapi.yaml](docs/openapi.yaml).

## Verify a checkout

Install Rust stable, the WASI targets, Python development headers, and Node 22. The web build uses the CLI from this checkout on Apple Silicon macOS or Linux x64. Leave provider credentials unset for local tests. Use a disposable database for interactive hosted development.

```bash
rustup target add wasm32-wasip1 wasm32-wasip2
cargo build --release --locked -p boxwren-server
cd web
npm ci
npx playwright install chromium
npm run lint && npm run typecheck && npm test
DATABASE_URL=postgresql://test:test@127.0.0.1:65534/test npm run build
npm run test:api && npm run test:e2e && npm run test:recovery
```

The build-only URL above is intentionally unreachable. See [operations](docs/OPERATIONS.md) for the full release checks, database migration, rollback and public probes.

## CI/CD

Workflows run only on a push to `main`. A pull request, any other branch, a tag push, a schedule, and a manual run do not start CI or CD. The only deploy target is production. The Vercel ignore command in `web/vercel.json` allows only a main branch build. Verify the effective provider settings before promotion.

A production publish runs on that same push when the commit subject starts with `release: v` and a version (`release: v1.2.3`). Any other push to `main` runs checks only. That publish:

1. Builds multi-OS `boxwren` CLI binaries and `libboxwren_ffi` artifacts and creates a GitHub Release
2. Runs `cargo publish -p boxwren` with the repository secret `CARGO_REGISTRY_TOKEN`
3. Builds and publishes `boxwren-py` wheels with the repository secret `PYPI_API_TOKEN` and the `pypi` environment

Pushing a `v*` tag by itself does not start a workflow. Both publish jobs require configured registry secrets. The reusable publishers run only after all CI checks for the same SHA pass. The complete subject must match the workspace version.

## License

MIT OR Apache-2.0. See `LICENSE-MIT` and `LICENSE-APACHE`.

## Community

[Report a bug](https://github.com/rejisterjack/boxwren/issues/new?template=bug_report.yml) · [Request a feature](https://github.com/rejisterjack/boxwren/issues/new?template=feature_request.yml) · [Improve the docs](https://github.com/rejisterjack/boxwren/issues/new?template=documentation.yml)

Read the [contribution guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md). For sensitive findings, [report privately](https://github.com/rejisterjack/boxwren/security/advisories/new).

[Release verification](docs/status/RELEASE_VERIFICATION.md) · [Project status](docs/status/PROJECT_STATUS_REPORT.md) · [Apache-2.0](LICENSE-APACHE) or [MIT](LICENSE-MIT)
