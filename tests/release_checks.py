"""Fail publication on mismatched release subjects or unguarded triggers."""
import os
import json
import tomllib
import subprocess
import tempfile
from pathlib import Path

version = tomllib.loads(Path("Cargo.toml").read_text())["workspace"]["package"]["version"]
py = tomllib.loads(Path("crates/boxwren-py/pyproject.toml").read_text())["project"]["version"]
assert version == py
for filename in ("release.yml", "python-wheels.yml"):
    workflow = Path(".github/workflows", filename).read_text()
    assert "workflow_call:" in workflow and "  push:" not in workflow
    assert "git tag -f" not in workflow
subject = os.getenv("COMMIT_MESSAGE", "").partition("\n")[0].strip()
if subject.startswith("release: v") and subject != f"release: v{version}":
    raise SystemExit(f"Expected release: v{version}")
print("Release checks passed for", version)

manifest = json.loads(Path("web/scripts/cli-assets.json").read_text())
assert manifest["version"] == "v" + version
assert f"version: {version}" in Path("docs/openapi.yaml").read_text()
config = tomllib.loads(Path("fly.toml").read_text())
http = config["http_service"]
assert http["force_https"] and http["internal_port"] == 8787
assert http["min_machines_running"] == 1 and http["auto_stop_machines"] == "off"
assert any(c["path"] == "/healthz" and c["method"] == "GET" for c in http["checks"])
assert config["env"]["BOXWREN_DB"].startswith(config["mounts"][0]["destination"] + "/")
go = Path("bindings/go/boxwren.go").read_text()
header = Path("crates/boxwren-ffi/include/boxwren.h").read_text()
prototypes = [line for line in go.split("*/")[0].splitlines() if "boxwren_" in line and line.endswith(";")]
assert len(prototypes) == 8 and all(p in header for p in prototypes)
print("Manifest, Fly port, probe, mount and C declarations checked")

# The deployment preflight must fail closed if inventory is unavailable.
with tempfile.TemporaryDirectory() as tmp:
    fixture = Path(tmp, "flyctl")
    for output, code, allowed in [
        ('[{"id":"a"}]', 0, True),
        ('[{"id":"a"},{"id":"b"}]', 0, False),
        ('[]', 0, False),
        ('', 1, False),
        ('[{"id":"a"}]', 1, False),
    ]:
        fixture.write_text(f"#!/bin/sh\necho '{output}'\nexit {code}\n")
        fixture.chmod(0o700)
        result = subprocess.run(
            ["bash", "tests/check_fly.sh", "inventory"],
            env={"PATH": os.environ["PATH"], "FLYCTL": str(fixture)},
            capture_output=True,
        )
        assert (result.returncode == 0) == allowed, (output, code, result.stderr)
print("Inventory preflight fixtures passed")
