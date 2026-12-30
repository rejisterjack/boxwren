# Boxwren performance report

Local run on macOS arm64, 30 December 2026. Tested commit `8a7190bfb425bfaf7f25228c380d80c38832bb7d`.

Warm Wasmtime engine initialization and repeated guest execution. Cold process startup and container comparisons have a separate methodology in docs/BENCHMARKS.md.

| Operation | Samples in ns per operation | Median in ns |
| --- | --- | --- |
| `engine_new` | 551000, 639000, 612000 | 612000 |
| `warm_engine_reuse` | 1299, 1368, 1301 | 1301 |

## Repeat and extend

Run `scripts/verify-release.sh performance` from a clean checkout. Archive the machine details and raw output. Repeat three times on an otherwise idle host using the same inputs and a known good revision. These local measurements include shared-machine effects. They do not establish production capacity.

## Sustained workload still required

Alternate fast guest additions, fuel exhaustion, explicit kills and slow policy responses on sibling handles. Track compilation separately, open file descriptors, outstanding workers and terminal run rows. Fail on lost ownership, leaked grants, stuck workers or a kill reported as timeout.

Use disposable data. Record a cold baseline, warm up for five minutes and run for 60 minutes at the expected peak rate. Then ramp to twice that rate in a controlled environment and drain. Capture throughput, error counts, p50, p95 and p99 latency, CPU, memory and queue depth where applicable every minute. Compare steady state and recovery with the baseline. Stop on an integrity failure, growing backlog that fails to drain or a breached service objective. Record the workload, threshold, decision and raw trace for each supported platform.

[Release checklist](RELEASE_CHECKLIST.md) · [Production readiness](PRODUCTION_READINESS.md)
