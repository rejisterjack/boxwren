use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use sha2::{Digest, Sha256};
use uuid::Uuid;

#[derive(Clone, Serialize)]
pub struct Account {
    pub id: String,
    pub email: String,
    pub active_key_id: String,
}

#[derive(Clone, Serialize)]
pub struct ApiKeyRow {
    pub id: String,
    pub name: String,
    pub prefix: String,
    pub created_at: String,
}

#[derive(Clone, Serialize)]
pub struct RunRow {
    pub id: String,
    pub status: String,
    pub duration_ms: u64,
    pub fuel_used: u64,
    pub created_at: String,
    #[serde(skip_serializing)]
    pub report_json: String,
}

#[derive(Debug, PartialEq)]
pub enum Revoke {
    Missing,
    Last,
    Deleted,
}

pub struct Db {
    conn: std::sync::Mutex<Connection>,
}

impl Db {
    pub fn open(path: &Path) -> Result<Self, String> {
        let conn = Connection::open(path).map_err(|err| err.to_string())?;
        conn.execute_batch(
            "
            PRAGMA foreign_keys=ON;
            CREATE TABLE IF NOT EXISTS accounts (
                id TEXT PRIMARY KEY,
                email TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS api_keys (
                id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id),
                name TEXT NOT NULL,
                prefix TEXT NOT NULL,
                hash TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS runs (
                id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id),
                status TEXT NOT NULL,
                duration_ms INTEGER NOT NULL,
                fuel_used INTEGER NOT NULL,
                report_json TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            UPDATE runs SET status='rejected',report_json='{\"schema_version\":1,\"status\":{\"kind\":\"rejected\",\"message\":\"server restarted\"}}' WHERE status='running';
            ",
        )
        .map_err(|err| err.to_string())?;
        Ok(Self {
            conn: std::sync::Mutex::new(conn),
        })
    }

    pub fn create_account(&self, email: &str) -> Result<(Account, String), String> {
        let id = Uuid::new_v4().to_string();
        let mut guard = self.conn.lock().map_err(|e| e.to_string())?;
        let conn = guard
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO accounts (id, email) VALUES (?1, ?2)",
            params![id, email],
        )
        .map_err(|err| err.to_string())?;
        let (key_row, api_key) = Self::insert_key(&conn, &id, "default")?;
        conn.commit().map_err(|e| e.to_string())?;
        Ok((
            Account {
                id,
                email: email.to_string(),
                active_key_id: key_row.id,
            },
            api_key,
        ))
    }

    pub fn create_key(&self, account_id: &str, name: &str) -> Result<(ApiKeyRow, String), String> {
        let mut guard = self.conn.lock().map_err(|e| e.to_string())?;
        let conn = guard
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(|e| e.to_string())?;
        let created = Self::insert_key(&conn, account_id, name)?;
        conn.commit().map_err(|e| e.to_string())?;
        Ok(created)
    }
    fn insert_key(
        conn: &Connection,
        account_id: &str,
        name: &str,
    ) -> Result<(ApiKeyRow, String), String> {
        let id = Uuid::new_v4().to_string();
        let raw = format!("bw_{}", hex::encode(rand_bytes(24)));
        let prefix: String = raw.chars().take(10).collect();
        let hash = hash_key(&raw);
        conn.execute(
            "INSERT INTO api_keys (id, account_id, name, prefix, hash) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, account_id, name, prefix, hash],
        )
        .map_err(|err| err.to_string())?;
        let created_at: String = conn
            .query_row(
                "SELECT created_at FROM api_keys WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .map_err(|err| err.to_string())?;
        Ok((
            ApiKeyRow {
                id,
                name: name.to_string(),
                prefix,
                created_at,
            },
            raw,
        ))
    }

    pub fn list_keys(&self, account_id: &str) -> Result<Vec<ApiKeyRow>, String> {
        let conn = self.conn.lock().map_err(|err| err.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, name, prefix, created_at FROM api_keys WHERE account_id = ?1 ORDER BY created_at DESC",
            )
            .map_err(|err| err.to_string())?;
        let rows = stmt
            .query_map(params![account_id], |row| {
                Ok(ApiKeyRow {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    prefix: row.get(2)?,
                    created_at: row.get(3)?,
                })
            })
            .map_err(|err| err.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|err| err.to_string())?;
        Ok(rows)
    }

    pub fn account_for_key(&self, api_key: &str) -> Result<Option<Account>, String> {
        let hash = hash_key(api_key);
        let conn = self.conn.lock().map_err(|err| err.to_string())?;
        conn.query_row(
            "SELECT a.id, a.email, k.id FROM accounts a
             JOIN api_keys k ON k.account_id = a.id
             WHERE k.hash = ?1",
            params![hash],
            |row| {
                Ok(Account {
                    id: row.get(0)?,
                    email: row.get(1)?,
                    active_key_id: row.get(2)?,
                })
            },
        )
        .optional()
        .map_err(|err| err.to_string())
    }

    pub fn insert_run(
        &self,
        id: &str,
        account_id: &str,
        status: &str,
        duration_ms: u64,
        fuel_used: u64,
        report_json: &str,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|err| err.to_string())?;
        conn.execute(
            "INSERT INTO runs (id, account_id, status, duration_ms, fuel_used, report_json)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                id,
                account_id,
                status,
                duration_ms as i64,
                fuel_used as i64,
                report_json
            ],
        )
        .map_err(|err| err.to_string())?;
        Ok(())
    }

    pub fn update_run(
        &self,
        id: &str,
        account_id: &str,
        status: &str,
        duration_ms: u64,
        fuel_used: u64,
        report_json: &str,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|err| err.to_string())?;
        let n = conn
            .execute(
                "UPDATE runs SET status = ?1, duration_ms = ?2, fuel_used = ?3, report_json = ?4
                 WHERE id = ?5 AND account_id = ?6 AND status = 'running'",
                params![
                    status,
                    duration_ms as i64,
                    fuel_used as i64,
                    report_json,
                    id,
                    account_id
                ],
            )
            .map_err(|err| err.to_string())?;
        if n == 0 {
            return Err("run not found".into());
        }
        Ok(())
    }

    pub fn list_runs(&self, account_id: &str) -> Result<Vec<RunRow>, String> {
        let conn = self.conn.lock().map_err(|err| err.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, status, duration_ms, fuel_used, created_at, report_json
                 FROM runs WHERE account_id = ?1 ORDER BY created_at DESC LIMIT 100",
            )
            .map_err(|err| err.to_string())?;
        let rows = stmt
            .query_map(params![account_id], |row| {
                Ok(RunRow {
                    id: row.get(0)?,
                    status: row.get(1)?,
                    duration_ms: row.get::<_, i64>(2)? as u64,
                    fuel_used: row.get::<_, i64>(3)? as u64,
                    created_at: row.get(4)?,
                    report_json: row.get(5)?,
                })
            })
            .map_err(|err| err.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|err| err.to_string())?;
        Ok(rows)
    }

    pub fn ready(&self) -> bool {
        self.conn.try_lock().is_ok_and(|conn| {
            conn.query_row("SELECT 1 FROM accounts LIMIT 0", [], |_| Ok(()))
                .optional()
                .is_ok()
        })
    }
    pub fn delete_key(&self, account_id: &str, key_id: &str) -> Result<Revoke, String> {
        let mut guard = self.conn.lock().map_err(|e| e.to_string())?;
        let conn = guard
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(|e| e.to_string())?;
        let (count,owns):(i64,bool)=conn.query_row("SELECT count(*), count(*) FILTER (WHERE id=?2)>0 FROM api_keys WHERE account_id=?1",params![account_id,key_id],|r| Ok((r.get(0)?,r.get(1)?))).map_err(|e|e.to_string())?;
        if !owns {
            return Ok(Revoke::Missing);
        }
        if count <= 1 {
            return Ok(Revoke::Last);
        }
        conn.execute(
            "DELETE FROM api_keys WHERE id=?1 AND account_id=?2",
            params![key_id, account_id],
        )
        .map_err(|e| e.to_string())?;
        conn.commit().map_err(|e| e.to_string())?;
        Ok(Revoke::Deleted)
    }
    pub fn delete_account(&self, account_id: &str) -> Result<bool, String> {
        let mut guard = self.conn.lock().map_err(|e| e.to_string())?;
        let conn = guard
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM runs WHERE account_id = ?1",
            params![account_id],
        )
        .map_err(|err| err.to_string())?;
        conn.execute(
            "DELETE FROM api_keys WHERE account_id = ?1",
            params![account_id],
        )
        .map_err(|err| err.to_string())?;
        let n = conn
            .execute("DELETE FROM accounts WHERE id = ?1", params![account_id])
            .map_err(|err| err.to_string())?;
        conn.commit().map_err(|e| e.to_string())?;
        Ok(n > 0)
    }

    pub fn get_run(&self, account_id: &str, id: &str) -> Result<Option<RunRow>, String> {
        let conn = self.conn.lock().map_err(|err| err.to_string())?;
        conn.query_row(
            "SELECT id, status, duration_ms, fuel_used, created_at, report_json
             FROM runs WHERE account_id = ?1 AND id = ?2",
            params![account_id, id],
            |row| {
                Ok(RunRow {
                    id: row.get(0)?,
                    status: row.get(1)?,
                    duration_ms: row.get::<_, i64>(2)? as u64,
                    fuel_used: row.get::<_, i64>(3)? as u64,
                    created_at: row.get(4)?,
                    report_json: row.get(5)?,
                })
            },
        )
        .optional()
        .map_err(|err| err.to_string())
    }
}

fn hash_key(api_key: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(api_key.as_bytes());
    hex::encode(hasher.finalize())
}

fn rand_bytes(n: usize) -> Vec<u8> {
    use rand::RngCore;
    let mut buf = vec![0u8; n];
    rand::rng().fill_bytes(&mut buf);
    buf
}

#[test]
fn concurrent_revoke_keeps_one_key() {
    let db = Db::open(Path::new(":memory:")).unwrap();
    let (a, k) = db.create_account("owner@example.org").unwrap();
    let (b, k2) = db.create_key(&a.id, "other").unwrap();
    std::thread::scope(|scope| {
        let one = scope.spawn(|| db.delete_key(&a.id, &a.active_key_id).unwrap());
        let two = scope.spawn(|| db.delete_key(&a.id, &b.id).unwrap());
        let results = [one.join().unwrap(), two.join().unwrap()];
        assert!(results.contains(&Revoke::Last) && results.contains(&Revoke::Deleted));
    });
    assert_ne!(
        db.account_for_key(&k).unwrap().is_some(),
        db.account_for_key(&k2).unwrap().is_some()
    );
}
#[test]
fn failed_initial_key_rolls_back_account() {
    let db = Db::open(Path::new(":memory:")).unwrap();
    db.conn.lock().unwrap().execute_batch("CREATE TRIGGER fail BEFORE INSERT ON api_keys BEGIN SELECT RAISE(ABORT,'failure'); END;").unwrap();
    assert!(db.create_account("test@example.org").is_err());
    assert_eq!(
        db.conn
            .lock()
            .unwrap()
            .query_row("SELECT count(*) FROM accounts", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        0
    );
}

#[test]
fn only_incomplete_runs_are_reconciled() {
    let path = std::env::temp_dir().join(format!("boxwren-restart-{}.sqlite", Uuid::new_v4()));
    let db = Db::open(&path).unwrap();
    let (owner, _) = db.create_account("x@y").unwrap();
    db.insert_run("a", &owner.id, "running", 0, 0, "{}")
        .unwrap();
    db.insert_run("b", &owner.id, "success", 0, 0, "{}")
        .unwrap();
    drop(db);
    let db = Db::open(&path).unwrap();
    assert_eq!(
        db.get_run(&owner.id, "a").unwrap().unwrap().status,
        "rejected"
    );
    assert_eq!(
        db.get_run(&owner.id, "b").unwrap().unwrap().status,
        "success"
    );
    drop(db);
    std::fs::remove_file(path).unwrap();
}
