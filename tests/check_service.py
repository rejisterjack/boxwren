"""Inject policy and storage failures against an isolated release server."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import socket
import sqlite3
import subprocess
import tempfile
import threading
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen


class Policy(BaseHTTPRequestHandler):
    decision = 204

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        assert body['action'] == 'boxwren.run' and body['entry'] == 'run'
        decision = self.decision
        if decision == 'slow':
            time.sleep(2)
            return
        self.send_response(decision)
        self.end_headers()

    def log_message(self, *args):
        pass


def exercise(db, policy):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        addr = '127.0.0.1:' + str(sock.getsockname()[1])
    url = 'http://' + addr
    module = {'entry': 'run', 'wasm_text': '(module (func (export "run") (result i32) i32.const 4))'}
    auth = {}

    def request(path, data=None, status=200, method=None):
        req = Request(url + path, headers={'Content-Type': 'application/json', **auth},
                      data=None if data is None else json.dumps(data).encode(), method=method)
        try:
            response = urlopen(req, timeout=5)
        except HTTPError as err:
            response = err
        with response:
            raw = response.read()
            assert response.status == status, (path, response.status, status)
            assert b'private-db-message' not in raw
            if status >= 400:
                assert response.headers.get('x-request-id')
            return json.loads(raw) if raw.startswith(b'{') else raw

    def start():
        proc = subprocess.Popen(['target/release/boxwren-server'], env={
            'BOXWREN_DB': str(db), 'BOXWREN_LISTEN': addr, 'KEYWARDEN_URL': policy,
        }, stdout=subprocess.DEVNULL)
        for _ in range(100):
            assert proc.poll() is None, 'release server exited'
            try:
                request('/readyz')
                return proc
            except OSError:
                time.sleep(.05)
        proc.terminate()
        proc.wait(timeout=5)
        raise TimeoutError('server never ready')

    proc = start()
    try:
        auth['Authorization'] = 'Bearer ' + request('/v1/accounts', {'email': 'test@example.org'})['api_key']
        for decision, expected in [(403, 403), (500, 503), ('slow', 503)]:
            Policy.decision = decision
            request('/v1/runs', module, expected)
        assert not request('/v1/runs')['runs']
        Policy.decision = 204
        conn = sqlite3.connect(db)
        try:
            for operation in ['INSERT', 'UPDATE']:
                conn.execute(f"""CREATE TRIGGER fail BEFORE {operation} ON runs
                    BEGIN SELECT RAISE(ABORT,'private-db-message'); END""")
                request('/v1/runs', module, 500)
                conn.execute('DROP TRIGGER fail')
            failed = request('/v1/runs')['runs']
            assert len(failed) == 1 and failed[0]['status'] == 'running'
            # A failed terminal write must not retain a worker or a kill handle.
            request('/v1/runs/' + failed[0]['id'] + '/kill', {}, 404)
            for _ in range(5):
                result = request('/v1/runs', module)
                assert result['report']['return_value'] == 4
            request('/v1/runs/' + result['id'] + '/kill', {}, 404)
            proc.terminate()
            proc.wait(timeout=5)
            proc = start()
            assert request('/v1/runs/' + failed[0]['id'])['status'] == 'rejected'
            assert request('/v1/runs/' + result['id'])['report']['return_value'] == 4
            conn.execute('ALTER TABLE accounts RENAME TO unavailable')
            request('/readyz', status=503)
            assert request('/healthz') == b'ok'
        finally:
            conn.close()
    finally:
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=5)


with tempfile.TemporaryDirectory() as work, ThreadingHTTPServer(('127.0.0.1', 0), Policy) as server:
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        exercise(Path(work) / 'check.sqlite', 'http://127.0.0.1:' + str(server.server_port))
    finally:
        server.shutdown()
        thread.join()
print('Policy, persistence failures, cleanup, restart, ownership and probes passed')
