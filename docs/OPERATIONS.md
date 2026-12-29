# Boxwren release and recovery

The hosted service runs the Next.js routes on Vercel with Neon. The optional Fly app runs Axum and SQLite. The two services have independent credentials, run histories and recovery procedures. Changing the Fly machine cannot recover the Vercel origin.

## Before promotion

1. Record the candidate SHA, previous healthy SHA and deployment ID, release tag, approved CLI digest, database restore point, operator and UTC time. Check the domain mapping and any provider restriction. Do not treat a successful build as proof that the edge is serving traffic.
2. Use a clean checkout of the exact candidate. Review the checks in [CI](../.github/workflows/ci.yml) and [local verification](status/RELEASE_VERIFICATION.md). Require a successful main-branch run, including both Python versions and the image check. A local run cannot verify hosted CI permissions.
3. Keep optional switches off until separately verified. Review [hosted settings](HOSTED.md) and [the environment template](../web/.env.example). Store all credentials in the host's secret store. Never paste keys, cookies, payloads, environment dumps or connection strings into the release record.
4. Back up Postgres using an approved encrypted destination and retain a restore point. Verify the restore in an isolated database before applying changes. Use a direct connection for migrations. For a new installation use the schema. For an existing installation run the numbered migrations in order. The functions, tables and triggers must be present before the application switches over.

```bash
# Existing database only, with an authorized connection already selected
set -e
for migration in web/db/migrations/*.sql
do
  psql -X -1 -v ON_ERROR_STOP=1 -f "$migration"
done
```

5. Verify the exact release subject with `COMMIT_MESSAGE='release: v0.2.6' python3 tests/release_checks.py`. Publishing requires a push to main with that exact subject and the registry secrets. Verify the tag resolved to the checked SHA, the GitHub assets include the C header and checksums, and the crates.io and PyPI files match the version. Never move a published tag to a different commit.
6. Compare the release asset digest against independent trusted build output for the same commit. Set the server-side Vercel build variables `BOXWREN_CLI_VERSION=v0.2.6` and `BOXWREN_CLI_SHA256` to the approved lowercase digest for `boxwren-x86_64-unknown-linux-musl`. Confirm project root `web`, production branch `main`, the repository ignore command, no preview override, and a pooled `DATABASE_URL`. Leave `NEXT_PUBLIC_BOXWREN_API_URL` empty. A build triggered before the new asset and checksum exist will fail closed. Build the verified SHA again after these inputs exist.
7. Before exposing traffic, check /healthz, /readyz and a synthetic execution on an isolated instance using the intended artifact. Confirm URL and SHA again after promotion. Save the probe results below.

## Probes and alerts

Run from the repository root. The first command makes four GET requests. Use the second only with authorization to create a synthetic account in the public database. It checks a demo and a persisted add report, then attempts to delete only that account in a finally block. A failed cleanup requires owner review. Avoid logging response bodies containing credentials.

```bash
node tests/public_smoke.mjs
BOXWREN_SYNTHETIC=1 node tests/public_smoke.mjs
```

| UTC time | Origin and deployment ID | SHA | / | /dashboard | /healthz | /readyz | Demo and saved run both 4 | Cleanup | Operator and decision |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | | |

Configure an independent probe every minute. Alert after three consecutive failures of either health endpoint, and immediately for deployment restrictions or failed terminal writes. Static health should return 200 and `ok`. Readiness should return 200 only with working dependencies. A 503 warrants checking DB availability, permissions and the executable trace before recycling an instance. Treat repeated 429s as potential capacity pressure. Inspect aggregate counts for `cli_rejected`, `cli_failure`, policy admission 503, `persistence_failure`, `terminal update failed` and `mail_failure`. Escalate exhausted mail jobs and running rows older than their permitted wall time plus the persistence retry window. Use request IDs and timestamps. Keep policy admission closed during outages.

For HTTP 402 with `DEPLOYMENT_DISABLED`, record the edge request ID. Verify the team, domain and deployment, then have the authorized owner establish the reason in Vercel and approve remediation. Do not infer the cause from the code alone or change billing automatically. Repeat all probes after remediation.

## Single-machine Axum

```bash
docker build -f Dockerfile.server -t boxwren-server:check .
bash tests/check_fly.sh
flyctl config validate --strict
bash tests/check_fly.sh inventory
```

The first smoke test uses a new Docker volume and removes its own fixtures. The read-only inventory preflight requires an authenticated CLI, optionally supplied as `FLYCTL`. Block upgrades on missing inventory, zero machines or multiple machines. Verify the machine is healthy in iad, HTTPS is enforced, and the correct persistent volume is mounted at /data. Ensure enrollment is disabled or protected by a server-only token. Drain runs before a supervised restart. The in-memory kill map cannot span machines. Verify the one-machine count, probes and a designated test account after restart.

## Restore and rollback

Run `bash tests/restore_check.sh` with Docker and the release server binary available. This exercises private Postgres and SQLite fixtures, including concurrent revokes, dump restoration, row ownership, report content and SQLite integrity. It never selects a production database.

- For Postgres, stop affected writes, preserve the current database and restore to a separate branch or database. Compare account, key and run counts, ownership, sample reports, functions and migration state. Test key rotation and a synthetic execution before an authorized connection cutover. Reconcile pending billing events and notices before resuming delivery.
- For SQLite, take a consistent online backup via the SQLite backup API or stop the process before taking a volume snapshot. Preserve the original including WAL files. Restore separately, run `PRAGMA integrity_check`, compare counts and verify an owned report. Switch volumes only while the process is stopped. Start one machine and confirm readiness and persistence.
- For an application regression, disable affected optional features first. Revert the application to a previously verified compatible deployment, keeping additive database changes while newer requests drain. Never roll back to a vulnerable CLI to restore availability. If no safe previous bundle exists, keep execution disabled and roll forward with a patched build. Recheck probes, credential behavior and report persistence before closing the incident.
