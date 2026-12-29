"""Execute the strings displayed in InstallTabs using checkout artifacts."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parent.parent
samples = json.loads((root / "web/lib/examples.json").read_text())
env = dict(os.environ, PATH=str(root / "target/release")+os.pathsep+os.environ["PATH"],
           CARGO_TARGET_DIR=str(root/"target"))
with tempfile.TemporaryDirectory() as temp:
    folder = Path(temp)
    def run(*args):
        return subprocess.check_output(args, cwd=folder, env=env, text=True).strip()
    assert run(sys.executable, "-c", samples["python"]) == "4"
    assert json.loads(run("sh", "-ec", samples["cli"]))["return_value"] == 4
    (folder / "main.go").write_text(samples["go"])
    module = "github.com/rejisterjack/boxwren/bindings/go"
    (folder / "go.mod").write_text(f"module example.org/consumer\n\ngo 1.22\nrequire {module} v0.0.0\nreplace {module} => {root}/bindings/go\n")
    assert json.loads(run("go", "run", "."))["return_value"] == 4
    (folder / "main.rs").write_text(samples["rust"])
    (folder / "Cargo.toml").write_text(f"""[package]
name = "example-consumer"
edition = "2024"
version = "0.1.0"
[[bin]]
name = "example-consumer"
path = "main.rs"
[dependencies]
boxwren = {{path="{root}/crates/boxwren"}}
""")
    (folder / "Cargo.lock").write_bytes((root / "Cargo.lock").read_bytes())
    assert run("cargo", "run", "--quiet") == "4"
print("Python, CLI, Go and Rust examples passed")
