#!/usr/bin/env bash
set -euo pipefail
if [ "${1:-}" = inventory ]; then
  inventory="$("${FLYCTL:-flyctl}" machines list --app boxwren-api --json)"
  printf '%s\n' "$inventory" | python3 -c 'import sys,json; items=json.load(sys.stdin); assert isinstance(items,list) and len(items)==1 and items[0].get("id"), "Expected exactly one machine"'
  exit
fi
token="$(openssl rand -hex 24)"
name="boxwren-check-$$"
volume="$(docker volume create)"
cleanup(){
 docker rm -f "$name" >/dev/null 2>&1 || true
 docker volume rm "$volume" >/dev/null
}
trap cleanup EXIT
docker run -d --name "$name" --mount "type=volume,src=$volume,dst=/data" -p 127.0.0.1::8787 -e BOXWREN_ENROLLMENT_TOKEN="$token" boxwren-server:check >/dev/null
ready(){
 url="http://$(docker port "$name" 8787/tcp | head -1)"
 curl -fsS --retry 8 --retry-connrefused --retry-delay 1 "$url/readyz"
 test "$(curl -fsS "$url/healthz")" = ok
}
ready
test "$(curl -s -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -d '{"email":"tester@example.org"}' "$url/v1/accounts")" = 403
key="$(curl -fsS -H "X-Boxwren-Enrollment: $token" -H 'Content-Type: application/json' -d '{"email":"tester@example.org"}' "$url/v1/accounts" | python3 -c 'import json,sys;print(json.load(sys.stdin)["api_key"])')"
test "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $key" -H 'Content-Type: application/json' -d '{"env":["PATH"],"wasm_text":"(module)"}' "$url/v1/runs")" = 403
docker restart "$name" >/dev/null
ready
curl -fsS -H "Authorization: Bearer $key" "$url/v1/me" | python3 -c 'import json,sys;assert json.load(sys.stdin)["email"]=="tester@example.org"'
echo 'Container enrollment, grant restrictions and persistence passed'
