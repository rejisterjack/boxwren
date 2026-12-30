# Boxwren production readiness

**Local suite passed. Public release on hold.** Local run on macOS arm64, 30 December 2026. Tested commit `8a7190bfb425bfaf7f25228c380d80c38832bb7d`.

The homepage returned HTTP 402 with DEPLOYMENT_DISABLED. Verify the project restriction with the hosting provider before promotion.

[Feature matrix](FEATURE_TEST_MATRIX.md) · [Performance](PERFORMANCE_REPORT.md) · [Release checklist](RELEASE_CHECKLIST.md) · [Machine-readable evidence](release-readiness.json)

## Scope

The matrix covers 83 historical features and 43 implementation tasks. 65 rows have local evidence, 7 need additional review and 11 need external verification.

62 workspace tests plus a separate 10,000-iteration stress case, 15 interpreter tests and eight CLI cases. The extracted crate passed 11 default tests and 15 with interpreters. Both Python 3.12 and 3.13 wheels passed installation, consumer and example checks. Chromium passed 14 cases with repeats. In an isolated copy of the same build with only the Playwright browser selection changed, WebKit passed all seven journeys. Firefox on macOS could not open its temporary profile and did not exercise the application. Counts overlap.

## Reproduce locally

Rust stable, both WASI targets, cargo-audit, cargo-deny, Go, a C compiler, CPython 3.12 and 3.13 with venv, maturin, Node 22 or 24, npm and Docker. Install Git, Bash, Python 3 and actionlint. Ensure the required loopback ports are free and provision disposable services only.

Run `scripts/verify-release.sh all` from the repository root at the intended commit. The runner uses committed sources. Check the printed result location, confirm the commit, require a zero exit and inspect each step for skipped cases. Keep raw logs private and redact credentials before sharing evidence.

Run `python3 scripts/check-release-evidence.py` to check references and summary counts. The workflow runs this consistency check after checkout. It does not retest the product or authorize publication.

Use `quick` for rapid feedback, `full` for integration, `release` for packaging or publication checks, `performance` for measurements and `all` for the combined run. See [`scripts/verify-release.sh`](../../scripts/verify-release.sh) for the exact selection. Keep toolchain caches separate from test data and avoid overlapping runs sharing fixed ports.

The successful retry reused local Cargo build directories. The first run passed the default crate tests but exceeded the 500 ms cancellation assertion with parallel interpreter tests. The retry serialized these suites and preserved the assertion. Use a cold build for promotion.

## Recorded results

No aggregate line or branch profile was captured for this candidate.

Full coverage targets, the 60-minute workload and the complete platform matrix remain unproven. Timings below are individual step durations. Zero seconds can mean a sub-second command.

| Step | Seconds | Exit |
| --- | --- | --- |
| `workflows` | 0 | 0 |
| `wasi` | 0 | 0 |
| `fmt` | 1 | 0 |
| `clippy` | 9 | 0 |
| `workspace` | 93 | 0 |
| `interpreters` | 98 | 0 |
| `cli` | 57 | 0 |
| `production` | 60 | 0 |
| `stress` | 38 | 0 |
| `service` | 3 | 0 |
| `restore` | 7 | 0 |
| `release-guards` | 0 | 0 |
| `c-build` | 0 | 0 |
| `c-consumer` | 1 | 0 |
| `vet` | 3 | 0 |
| `bindings` | 5 | 0 |
| `install` | 8 | 0 |
| `types` | 4 | 0 |
| `lint` | 8 | 0 |
| `unit` | 2 | 0 |
| `build` | 79 | 0 |
| `api` | 7 | 0 |
| `chromium` | 1 | 0 |
| `browser` | 31 | 0 |
| `recovery` | 15 | 0 |
| `deny` | 2 | 0 |
| `audit` | 3 | 0 |
| `web-audit` | 1 | 0 |
| `package` | 10 | 0 |
| `packaged` | 25 | 0 |
| `venv-3.12` | 3 | 0 |
| `wheel-3.12` | 193 | 0 |
| `install-3.12` | 0 | 0 |
| `consumer-3.12` | 1 | 0 |
| `examples-3.12` | 11 | 0 |
| `venv-3.13` | 2 | 0 |
| `wheel-3.13` | 4 | 0 |
| `install-3.13` | 0 | 0 |
| `consumer-3.13` | 1 | 0 |
| `examples-3.13` | 3 | 0 |
| `checksums` | 0 | 0 |
| `startup-1` | 1 | 0 |
| `startup-2` | 0 | 0 |
| `startup-3` | 1 | 0 |

## Local artifact identity

| Local file | SHA-256 |
| --- | --- |
| `boxwren` | `77db67a7baf2cda355be3f538d54182f0f68396b6c9e91c3779f0dc18a17d398` |
| `boxwren-0.2.6.crate` | `cff3f7d92f047e8f14ef0c76a08b8c357cd4df647176bb9da812e4459636e9c6` |
| `boxwren_py-0.2.6-cp312-cp312-macosx_11_0_arm64.whl` | `f1b4db394267ea27dc192cc6171f8d0bbe0e0d527cbb09e3662e893a652a08e1` |
| `boxwren_py-0.2.6-cp313-cp313-macosx_11_0_arm64.whl` | `834e9f3d33d93d0c4ba3cb0156c230fa9c6e0ff758e989b11107ff12e9171c1b` |

## External checks

| UTC | Read-only GET | HTTP | Provider response |
| --- | --- | --- | --- |
| 2026-12-30T13:21:58+00:00 | https://boxwren.rejisterjack.com/ | 402 | x-vercel-error: DEPLOYMENT_DISABLED |

Rehearse the signed CLI digest check, verify the published crate, wheels and binaries, confirm persistent Fly storage and validate real identity, mail and test billing callbacks.

## Recovery

Restore the PostgreSQL dump and SQLite snapshot into independent stores. Verify account ownership, revoked keys and execution results before restarting workers.

For earlier results and environment-specific limits see [release verification](RELEASE_VERIFICATION.md). The read-only checks above reflect the last observed public deployment. No publication, migration of live data or release approval follows from a local run.
