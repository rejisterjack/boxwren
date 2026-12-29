//! Optional WASI guest interpreters for Python and JavaScript source.
//!
//! These are **guest** modules under the same deny-by-default limits. They are
//! not a host-embedded CPython or V8. Enable with Cargo feature `interpreters`.

use std::fs;
use std::path::{Path, PathBuf};

use crate::caps::{DirGrant, Grants};
use crate::engine::{Engine, KillHandle};
use crate::error::Error;
use crate::limits::Limits;
use crate::report::Report;
use crate::run::{Entry, RunRequest};

const MICROPYTHON: &[u8] = include_bytes!("../guests/micropython-wasi.wasm");
const QUICKJS: &[u8] = include_bytes!("../guests/qjs-wasi.wasm");

/// MicroPython WASI module bytes (feature `interpreters`).
pub fn micropython_wasm() -> &'static [u8] {
    MICROPYTHON
}

/// QuickJS WASI module bytes (feature `interpreters`).
pub fn quickjs_wasm() -> &'static [u8] {
    QUICKJS
}

/// Run a Python source string via the bundled MicroPython WASI guest.
pub fn execute_python(
    engine: &Engine,
    source: &str,
    limits: Limits,
    grants: Grants,
) -> Result<Report, Error> {
    execute_python_with(engine, &engine.kill_handle(), source, limits, grants)
}
fn execute_python_with(
    engine: &Engine,
    kill: &KillHandle,
    source: &str,
    limits: Limits,
    grants: Grants,
) -> Result<Report, Error> {
    script(
        engine,
        kill,
        MICROPYTHON,
        vec!["micropython".into(), "-c".into(), source.into()],
        limits,
        grants,
    )
}

fn script(
    engine: &Engine,
    kill: &KillHandle,
    wasm: &[u8],
    args: Vec<String>,
    limits: Limits,
    grants: Grants,
) -> Result<Report, Error> {
    let has_net = !grants.net.is_empty();
    let mut report = engine.execute_with(
        RunRequest {
            wasm: wasm.to_vec(),
            entry: Entry::Command { args },
            limits,
            grants,
            args: vec![],
        },
        kill,
    )?;
    if has_net {
        report
            .warnings
            .push("Preview 1 scripts cannot initiate socket connections".into());
    }
    Ok(report)
}

/// Run a JavaScript source file via the bundled QuickJS WASI guest.
pub fn execute_javascript(
    engine: &Engine,
    source: &str,
    limits: Limits,
    grants: Grants,
) -> Result<Report, Error> {
    execute_javascript_with(engine, &engine.kill_handle(), source, limits, grants)
}
struct TempDir(PathBuf);
impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
fn execute_javascript_with(
    engine: &Engine,
    kill: &KillHandle,
    source: &str,
    limits: Limits,
    mut grants: Grants,
) -> Result<Report, Error> {
    if !engine.same_engine(kill) {
        return Err(Error::ForeignKillHandle);
    }
    if grants
        .dirs
        .iter()
        .any(|d| d.guest.trim_end_matches('/') == "/work")
    {
        return Err(Error::BadGrant("/work is reserved by QuickJS".into()));
    }
    let temp = TempDir(tempfile_dir()?);
    let dir = &temp.0;
    let script_path = dir.join("script.js");
    fs::write(&script_path, source)
        .map_err(|err| Error::BadGrant(format!("write script: {err}")))?;
    grants.dirs.push(DirGrant {
        host: dir.clone(),
        guest: "/work".into(),
        writable: false,
    });
    script(
        engine,
        kill,
        QUICKJS,
        vec!["qjs".into(), "/work/script.js".into()],
        limits,
        grants,
    )
}

/// Run a Python file from the host (file is read on the host, then `-c`).
pub fn execute_python_file(
    engine: &Engine,
    path: &Path,
    limits: Limits,
    grants: Grants,
) -> Result<Report, Error> {
    execute_python_file_with(engine, &engine.kill_handle(), path, limits, grants)
}

pub fn execute_python_file_with(
    engine: &Engine,
    kill: &KillHandle,
    path: &Path,
    limits: Limits,
    grants: Grants,
) -> Result<Report, Error> {
    let source = fs::read_to_string(path)
        .map_err(|err| Error::BadGrant(format!("read {}: {err}", path.display())))?;
    execute_python_with(engine, kill, &source, limits, grants)
}

/// Run a JavaScript file from the host.
pub fn execute_javascript_file(
    engine: &Engine,
    path: &Path,
    limits: Limits,
    grants: Grants,
) -> Result<Report, Error> {
    execute_javascript_file_with(engine, &engine.kill_handle(), path, limits, grants)
}

pub fn execute_javascript_file_with(
    engine: &Engine,
    kill: &KillHandle,
    path: &Path,
    limits: Limits,
    grants: Grants,
) -> Result<Report, Error> {
    let source = fs::read_to_string(path)
        .map_err(|err| Error::BadGrant(format!("read {}: {err}", path.display())))?;
    execute_javascript_with(engine, kill, &source, limits, grants)
}

fn tempfile_dir() -> Result<PathBuf, Error> {
    let dir = std::env::temp_dir().join(format!(
        "boxwren-js-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    ));
    let mut builder = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder
        .create(&dir)
        .map_err(|err| Error::BadGrant(format!("temp dir: {err}")))?;
    Ok(dir)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn python_hello() {
        let engine = Engine::new().unwrap();
        let report = execute_python(
            &engine,
            "print('hello-from-py')",
            Limits {
                wall_time: Duration::from_secs(5),
                ..Limits::default()
            },
            Grants::default(),
        )
        .unwrap();
        assert!(report.success(), "{report:?}");
        assert!(report.stdout.contains("hello-from-py"), "{report:?}");
    }

    #[test]
    fn python_secret_read_stays_blocked() {
        let engine = Engine::new().unwrap();
        let report = execute_python(
            &engine,
            "print(open('/etc/passwd').read())",
            Limits {
                wall_time: Duration::from_secs(5),
                ..Limits::default()
            },
            Grants::default(),
        )
        .unwrap();
        assert!(!report.stdout.contains("root:"), "{report:?}");
    }

    #[test]
    fn javascript_hello() {
        let engine = Engine::new().unwrap();
        let report = execute_javascript(
            &engine,
            "console.log('hello-from-js');",
            Limits {
                wall_time: Duration::from_secs(5),
                ..Limits::default()
            },
            Grants::default(),
        )
        .unwrap();
        assert!(report.success(), "{report:?}");
        assert!(report.stdout.contains("hello-from-js"), "{report:?}");
    }

    #[test]
    fn scripts_journal_only_environment_names_and_reject_foreign_handles() {
        let engine = Engine::new().unwrap();
        let other = Engine::new().unwrap();
        for (runtime, source) in [
            (execute_python_with as Runner, "print(4)"),
            (execute_javascript_with as Runner, "print(4);"),
        ] {
            let mut grants = Grants::default();
            grants
                .env
                .push(crate::EnvGrant::parse("TEST_FLAG=internal-value").unwrap());
            let result = runtime(
                &engine,
                &engine.kill_handle(),
                source,
                Limits::default(),
                grants,
            )
            .unwrap();
            assert!(result.success(), "{result:?}");
            assert!(
                result
                    .events
                    .iter()
                    .any(|e| e.kind == crate::EventKind::Env && e.target == "TEST_FLAG")
            );
            assert!(!result.to_json().contains("internal-value"));
            assert!(matches!(
                runtime(
                    &engine,
                    &other.kill_handle(),
                    source,
                    Limits::default(),
                    Grants::default()
                ),
                Err(Error::ForeignKillHandle)
            ));
        }
    }
    type Runner = fn(&Engine, &KillHandle, &str, Limits, Grants) -> Result<Report, Error>;
}
