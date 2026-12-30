#!/usr/bin/env bash
# Execute exactly the checked-in candidate. Never source a developer .env.
set -euo pipefail
cd "$(dirname "$0")/.."
if (( $# > 1 )); then echo "Expected one mode" >&2; exit 2; fi
mode=${1:-quick}
case "$mode" in
  quick|full|release|performance|all) ;;
  *) echo "usage: $0 [quick|full|release|performance|all]" >&2; exit 2 ;;
esac
if [[ -n "$(git status --porcelain)" ]]; then
  echo "Commit or set aside changes before verifying HEAD." >&2
  exit 2
fi
sha=$(git rev-parse HEAD)
umask 077
report=$(mktemp -d "${TMPDIR:-/tmp}/boxwren-verification.XXXXXXXX")
echo "Verification results in $report"
git clone --quiet --local . "$report/source"
cd "$report/source"
git checkout -q --detach "$sha"
git remote set-url origin https://github.com/rejisterjack/boxwren.git
# Opt in only for a trusted local retry. Never reuse packages or final binaries.
if [[ -n "${BOXWREN_RETRY_FROM:-}" ]]; then
  prior="$BOXWREN_RETRY_FROM/source/target"
  [[ "$prior" = /* && -d "$prior/debug" && -d "$prior/release" ]] || exit 2
  mkdir target
  for profile in debug release; do
    mkdir "target/$profile"
    cp -pR "$prior/$profile/build" "target/$profile/"
    for part in deps .fingerprint; do
      if [[ -d "$prior/$profile/$part" ]]; then
        cp -pR "$prior/$profile/$part" "target/$profile/"
      fi
    done
  done
  echo "Reused local Cargo build cache" > "$report/cache.log"
fi
# Pass only toolchain configuration. Do not inherit service or database secrets.
exec env -i PATH="$PATH" HOME="$HOME" TMPDIR="${TMPDIR:-/tmp}" \
  LANG="${LANG:-C.UTF-8}" CI=1 NEXT_TELEMETRY_DISABLED=1 GOMAXPROCS=4 \
  bash -s "$mode" "$sha" "$report" <<'VERIFY'
set -euo pipefail
mode=$1 sha=$2 report=$3
touch "$report/steps.tsv"
finish() {
  rc=$?
  trap - EXIT
  set +e
  python3 - "$mode" "$sha" "$report" "$rc" <<'RESULT'
import json, pathlib, sys
mode, commit, directory, code = sys.argv[1:]
root = pathlib.Path(directory)
steps = []
for line in (root / "steps.tsv").read_text().splitlines():
    name, elapsed, status = line.split("\t")
    steps.append(dict(name=name, seconds=int(elapsed), exit_code=int(status)))
if code == "0":
    import shutil
    try:
        shutil.rmtree(root / "source")
    except OSError as error:
        print(f"Could not clean temporary checkout: {error}", file=sys.stderr)
        code = "1"
        steps.append(dict(name="cleanup", seconds=0, exit_code=1))
result = dict(mode=mode, commit=commit, exit_code=int(code), steps=steps)
(root / "result.json").write_text(json.dumps(result, indent=2) + "\n")
print(root / "result.json")
sys.exit(int(code))
RESULT
  exit "$?"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
run() {
  local name=$1 start=$SECONDS rc=0
  shift
  echo "Running $name"
  "$@" </dev/null >"$report/$name.log" 2>&1 || rc=$?
  printf '%s\t%s\t%s\n' "$name" "$((SECONDS-start))" "$rc" >> "$report/steps.tsv"
  if ((rc != 0)); then tail -40 "$report/$name.log" >&2; exit "$rc"; fi
}
run workflows actionlint
export CARGO_BUILD_JOBS=4
run wasi rustup target add wasm32-wasip1 wasm32-wasip2
if [[ "$mode" != performance ]]; then
  run fmt cargo fmt --all --check
  run clippy cargo clippy --locked --workspace --all-targets -- -D warnings
  run workspace cargo test --locked --workspace --no-default-features
fi
if [[ "$mode" = full || "$mode" = all || "$mode" = release ]]; then
  run interpreters cargo test --locked -p boxwren --features interpreters --lib -- --test-threads=1
  run cli cargo test --locked -p boxwren-cli --test cli -- --test-threads=1
  run production cargo build --locked --workspace --release
  run stress env BOXWREN_FUZZ_ITERS=10000 cargo test --locked -p boxwren --test fuzz_smoke --release -- --ignored
  run service python3 tests/check_service.py
  run restore bash tests/restore_check.sh
  run release-guards python3 tests/release_checks.py
  run c-build cc -Icrates/boxwren-ffi/include crates/boxwren-ffi/tests/consumer.c -Ltarget/release -Wl,-rpath,"$PWD/target/release" -lboxwren_ffi -o target/consumer
  run c-consumer target/consumer
  (cd bindings/go && run vet go vet ./... && run bindings go test -race -count=1 ./...)
  (
    cd web
    run install npm ci
    run types npm run typecheck
    run lint npm run lint
    run unit npm test
    run build env DATABASE_URL=postgresql://test:test@127.0.0.1:65534/test npm run build
    run api npm run test:api
    run chromium npx --no-install playwright install chromium
    run browser npm run test:e2e -- --repeat-each=2
    run recovery npm run test:recovery
  )
fi
if [[ "$mode" = release || "$mode" = all ]]; then
  run deny cargo deny check
  run audit cargo audit
  run web-audit npm audit --prefix web --omit=dev
  run package cargo package --locked -p boxwren
  run packaged python3 tests/package_consumer.py
  for v in 3.12 3.13; do
    out="$report/python-$v"
    run "venv-$v" "python$v" -m venv "$out"
    run "wheel-$v" maturin build --locked --manifest-path crates/boxwren-py/Cargo.toml --features extension-module --release -i "$out/bin/python" --out "$out"
    run "install-$v" "$out/bin/python" -m pip install --no-index "$out"/*.whl
    run "consumer-$v" "$out/bin/python" -m unittest discover -s crates/boxwren-py/tests
    run "examples-$v" "$out/bin/python" tests/check_examples.py
  done
  mkdir "$report/artifacts"
  cp target/release/boxwren target/package/*.crate "$report"/python-*/*.whl "$report/artifacts/"
  (cd "$report/artifacts" && run checksums shasum -a 256 ./*)
fi
if [[ "$mode" = performance || "$mode" = all ]]; then
  for n in 1 2 3; do
    run "startup-$n" cargo run --locked -p boxwren --release --example startup
  done
fi
VERIFY
