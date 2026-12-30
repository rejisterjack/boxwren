"""Verify the default and optional features from an isolated crate archive."""
from pathlib import Path
import subprocess
import tempfile
import tarfile
import os
import tomllib

root = Path.cwd()
version = tomllib.loads((root / "Cargo.toml").read_text())["workspace"]["package"]["version"]
with tempfile.TemporaryDirectory() as tmp:
    with tarfile.open(root / f"target/package/boxwren-{version}.crate") as archive:
        archive.extractall(tmp, filter="data")
    crate = Path(tmp) / f"boxwren-{version}"
    for name in ["micropython-wasi.wasm", "qjs-wasi.wasm"]:
        assert (crate / "guests" / name).read_bytes() == (root / "crates/boxwren/guests" / name).read_bytes()
    for flags in [[], ["--features", "interpreters"]]:
        # Do not compete with interpreter compilation during the 500 ms kill check.
        subprocess.run(["cargo", "test", "--lib", *flags, "--", "--test-threads=1"],
                       cwd=crate, env=dict(os.environ, CARGO_TARGET_DIR=str(root / "target")), check=True)
