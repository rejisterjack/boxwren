#!/usr/bin/env bash
# Never read production credentials or attach an existing data volume.
set -euo pipefail
db="$(docker run -d --rm --network none -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" postgres:17-alpine)"
work="$(mktemp -d)"
cleanup(){
 docker stop "$db" >/dev/null
 rm -f "$work/one" "$work/two"
 rmdir "$work"
}
trap cleanup EXIT
for _ in $(seq 1 60); do
 if docker exec "$db" pg_isready -U postgres -h 127.0.0.1 >/dev/null;then break;fi
 sleep 1
done
sql(){ docker exec -i "$db" psql -X -qAt -U postgres -v ON_ERROR_STOP=1 "$@"; }
sql <web/db/schema.sql
sql <<'SQL'
INSERT INTO accounts(id,email) VALUES ('owner','owner@example.org');
SELECT bw_issue('owner','a','first','prefix','dummy1');
SELECT bw_issue('owner','b','second','prefix','dummy2');
INSERT INTO runs(id,account_id,status,duration_ms,fuel_used,report_json) VALUES('run','owner','success',1,2,'{"return_value":4}');
SQL
for migration in web/db/migrations/*.sql; do sql <"$migration"; done
sql -c "BEGIN; SELECT bw_revoke('owner','a'); SELECT pg_sleep(0.2); COMMIT" >"$work/one" &
first=$!
sql -c "SELECT bw_revoke('owner','b')" >"$work/two" &
second=$!
wait "$first"
wait "$second"
test "$(cat "$work/one" "$work/two" | grep -E '^[0-9]+$' | sort | xargs)" = "204 400"
test "$(sql -c 'SELECT count(*) FROM api_keys')" = 1
sql -c 'CREATE DATABASE restored'
docker exec "$db" pg_dump -U postgres postgres | sql -d restored >/dev/null
query="SELECT (SELECT count(*) FROM accounts),(SELECT count(*) FROM api_keys),account_id,report_json->>'return_value' FROM runs"
test "$(sql -d restored -c "$query")" = "1|1|owner|4"
test "$(sql -c "$query")" = "$(sql -d restored -c "$query")"
python3 - <<'PY'
import pathlib, sqlite3, tempfile, json, subprocess, os, time, urllib.request
with tempfile.TemporaryDirectory() as tmp:
    source = pathlib.Path(tmp) / "source.sqlite"
    server=subprocess.Popen(["target/release/boxwren-server"],env={"BOXWREN_DB":str(source),"BOXWREN_LISTEN":"127.0.0.1:3199"},stdout=subprocess.DEVNULL)
    try:
        for _ in range(100):
            if server.poll() is not None: raise RuntimeError("server failed")
            if source.exists() and source.stat().st_size>0: break
            time.sleep(.1)
        time.sleep(.25)
        assert server.poll() is None
        def call(path,body,headers):
            req=urllib.request.Request("http://127.0.0.1:3199/v1/"+path,data=json.dumps(body).encode(),headers={"Content-Type":"application/json",**headers})
            with urllib.request.urlopen(req,timeout=10) as r: return json.load(r)
        owner=call("accounts",{"email":"test@example.org"},{})
        call("runs",{"wasm_text":'(module (func (export "run") (result i32) i32.const 4))',"entry":"run"},{"Authorization":"Bearer "+owner["api_key"]})
        conn=sqlite3.connect(source)
        restored=sqlite3.connect(pathlib.Path(tmp)/"restored.sqlite")
        conn.backup(restored)
        for table in ("accounts","api_keys","runs"):
            assert restored.execute("select count(*) from "+table).fetchone()[0]==1
        row=restored.execute("SELECT account_id,report_json FROM runs").fetchone()
        assert row[0]==owner["id"] and json.loads(row[1])["return_value"]==4
        assert restored.execute("pragma integrity_check").fetchone()[0]=="ok"
        restored.close()
        conn.close()
    finally:
        server.terminate()
        server.wait(timeout=10)
PY
echo 'PostgreSQL concurrent revoke, pg_dump restore and SQLite backup passed'
