//! Hosted Boxwren API. Software fault isolation is not a VM — see docs/HOSTED.md.

mod db;
mod policy;

use std::collections::HashMap;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::body::Body;
use axum::extract::{Path, Request, State};
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use boxwren::{
    DirGrant, Entry, EnvGrant, Grants, KillHandle, Limits, NetGrant, Report, RunRequest, Status,
};
use clap::Parser;
use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::trace::TraceLayer;
use uuid::Uuid;

use crate::db::{Account, ApiKeyRow, Db, RunRow};
use crate::policy::preflight_keywarden;

/// Default browser origins allowed when `BOXWREN_CORS_ORIGINS` is unset.
const DEFAULT_CORS_ORIGINS: &[&str] = &[
    "http://127.0.0.1:3000",
    "http://localhost:3000",
    "https://boxwren.rejisterjack.com",
];

#[derive(Parser, Debug)]
#[command(name = "boxwren-server")]
struct Args {
    #[arg(long, env = "BOXWREN_LISTEN", default_value = "127.0.0.1:8787")]
    listen: SocketAddr,
    #[arg(long, env = "BOXWREN_DB", default_value = "boxwren-server.sqlite")]
    db: PathBuf,
    /// Optional Keywarden admission URL. POST JSON `{ "action": "boxwren.run", ... }`.
    #[arg(long, env = "KEYWARDEN_URL")]
    keywarden_url: Option<String>,
    /// Comma-separated CORS allowlist. Defaults to localhost:3000 and the public site.
    #[arg(long, env = "BOXWREN_CORS_ORIGINS")]
    cors_origins: Option<String>,
    /// Max `/v1` requests per client key per window.
    #[arg(long, env = "BOXWREN_RATE_LIMIT", default_value_t = 60)]
    rate_limit: u32,
    /// Rate-limit window in seconds.
    #[arg(long, env = "BOXWREN_RATE_WINDOW_SECS", default_value_t = 60)]
    rate_window_secs: u64,
}

struct RateLimiter {
    limit: u32,
    window: Duration,
    hits: Mutex<HashMap<String, (Instant, u32)>>,
}

impl RateLimiter {
    fn new(limit: u32, window: Duration) -> Self {
        Self {
            limit: limit.max(1),
            window,
            hits: Mutex::new(HashMap::new()),
        }
    }

    async fn check(&self, key: &str) -> bool {
        let mut guard = self.hits.lock().await;
        let now = Instant::now();
        // Unique Authorization headers would otherwise stay in this map forever.
        if guard.len() > 1024 {
            guard.retain(|_, (start, _)| now.duration_since(*start) < self.window);
            if guard.len() >= 4096 && !guard.contains_key(key) {
                return false;
            }
        }
        let entry = guard.entry(key.to_string()).or_insert((now, 0));
        if now.duration_since(entry.0) >= self.window {
            *entry = (now, 0);
        }
        if entry.1 >= self.limit {
            return false;
        }
        entry.1 += 1;
        true
    }
}

struct AppState {
    db: Db,
    exposed: bool,
    enrollment: Option<String>,
    workers: Arc<tokio::sync::Semaphore>,
    engine: boxwren::Engine,
    inflight: Mutex<HashMap<String, KillHandle>>,
    keywarden_url: Option<String>,
    limiter: RateLimiter,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "boxwren_server=info,tower_http=info".into()),
        )
        .init();
    let args = Args::parse();
    // Railway health-checks $PORT. BOXWREN_LISTEN remains the local default.
    let listen = listen_addr(args.listen, std::env::var("PORT").ok().as_deref());
    let db = Db::open(&args.db)?;
    let engine = boxwren::Engine::new()?;
    let state = Arc::new(AppState {
        db,
        engine,
        inflight: Mutex::new(HashMap::new()),
        exposed: !listen.ip().is_loopback(),
        enrollment: std::env::var("BOXWREN_ENROLLMENT_TOKEN")
            .ok()
            .filter(|v| !v.trim().is_empty()),
        workers: Arc::new(tokio::sync::Semaphore::new(4)),
        keywarden_url: args.keywarden_url.filter(|v| !v.trim().is_empty()),
        limiter: RateLimiter::new(
            args.rate_limit,
            Duration::from_secs(args.rate_window_secs.max(1)),
        ),
    });

    let origins = parse_cors_origins(args.cors_origins.as_deref());
    let app = build_app(state, &origins);

    tracing::info!(%listen, db = %args.db.display(), "listening");
    let listener = tokio::net::TcpListener::bind(listen).await?;
    axum::serve(listener, app).await?;
    Ok(())
}

/// `PORT` wins when it is a non-zero port, so a platform health check and the
/// process bind the same socket. Anything else keeps the configured address.
fn listen_addr(configured: SocketAddr, port: Option<&str>) -> SocketAddr {
    let Some(raw) = port.map(str::trim).filter(|value| !value.is_empty()) else {
        return configured;
    };
    match raw.parse::<u16>() {
        Ok(port) if port != 0 => SocketAddr::from(([0, 0, 0, 0], port)),
        _ => configured,
    }
}

fn parse_cors_origins(raw: Option<&str>) -> Vec<String> {
    match raw {
        Some(s) if !s.trim().is_empty() => s
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .collect(),
        _ => DEFAULT_CORS_ORIGINS
            .iter()
            .map(|s| (*s).to_string())
            .collect(),
    }
}

fn cors_layer(origins: &[String]) -> CorsLayer {
    let values: Vec<HeaderValue> = origins
        .iter()
        .filter_map(|origin| origin.parse().ok())
        .collect();
    CorsLayer::new()
        .allow_origin(AllowOrigin::list(values))
        .allow_methods([Method::GET, Method::POST, Method::DELETE, Method::OPTIONS])
        .allow_headers([
            axum::http::header::AUTHORIZATION,
            axum::http::header::CONTENT_TYPE,
            HeaderName::from_static("x-requested-with"),
        ])
}

fn build_app(state: Arc<AppState>, cors_origins: &[String]) -> Router {
    let v1 = Router::new()
        .route("/v1/accounts", post(create_account))
        .route("/v1/me", get(me).delete(delete_account))
        .route("/v1/keys", get(list_keys).post(create_key))
        .route("/v1/keys/{id}", delete(delete_key))
        .route("/v1/runs", get(list_runs).post(create_run))
        .route("/v1/runs/{id}", get(get_run))
        .route("/v1/runs/{id}/kill", post(kill_run))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            rate_limit_middleware,
        ));

    Router::new()
        .route("/healthz", get(|| async { "ok" }))
        .route(
            "/readyz",
            get(|State(state): State<Arc<AppState>>| async move {
                if matches!(
                    tokio::time::timeout(
                        Duration::from_secs(1),
                        tokio::task::spawn_blocking(move || state.db.ready())
                    )
                    .await,
                    Ok(Ok(true))
                ) {
                    StatusCode::OK
                } else {
                    StatusCode::SERVICE_UNAVAILABLE
                }
            }),
        )
        .merge(v1)
        .layer(cors_layer(cors_origins))
        .layer(TraceLayer::new_for_http())
        .layer(middleware::from_fn(security_headers))
        .with_state(state)
}

async fn security_headers(request: Request, next: Next) -> Response {
    let started = Instant::now();
    let request_id = Uuid::new_v4().to_string();
    let mut response = next.run(request).await;
    tracing::info!(%request_id,status=response.status().as_u16(),elapsed_ms=started.elapsed().as_millis(),"request");
    response
        .headers_mut()
        .insert("x-request-id", HeaderValue::from_str(&request_id).unwrap());
    let headers = response.headers_mut();
    headers.insert(
        HeaderName::from_static("x-content-type-options"),
        HeaderValue::from_static("nosniff"),
    );
    headers.insert(
        HeaderName::from_static("x-frame-options"),
        HeaderValue::from_static("DENY"),
    );
    headers.insert(
        HeaderName::from_static("referrer-policy"),
        HeaderValue::from_static("no-referrer"),
    );
    response
}

async fn rate_limit_middleware(
    State(state): State<Arc<AppState>>,
    request: Request<Body>,
    next: Next,
) -> Result<Response, ApiError> {
    let key = rate_limit_key(request.headers());
    if !state.limiter.check(&key).await {
        return Err(ApiError {
            status: StatusCode::TOO_MANY_REQUESTS,
            message: "rate limit exceeded".into(),
        });
    }
    Ok(next.run(request).await)
}

fn rate_limit_key(headers: &HeaderMap) -> String {
    headers
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .map(|header| {
            use sha2::{Digest, Sha256};
            // Hash the whole header. A 48-character prefix collides for real bearer tokens.
            format!("auth:{}", hex::encode(Sha256::digest(header.as_bytes())))
        })
        .unwrap_or_else(|| "anon".into())
}

#[derive(Deserialize)]
struct CreateAccount {
    email: String,
}

#[derive(Serialize)]
struct CreateAccountResponse {
    id: String,
    email: String,
    api_key: String,
}

async fn create_account(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    payload: Result<Json<CreateAccount>, axum::extract::rejection::JsonRejection>,
) -> Result<Json<CreateAccountResponse>, ApiError> {
    let Json(body) = payload.map_err(|_| ApiError::bad("invalid request body".into()))?;
    if state.exposed
        && !state.enrollment.as_ref().is_some_and(|expected| {
            headers
                .get("x-boxwren-enrollment")
                .is_some_and(|h| h.as_bytes() == expected.as_bytes())
        })
    {
        return Err(ApiError::forbidden("operator enrollment required"));
    }
    let email = body.email.trim().to_lowercase();
    if !valid_email(&email) {
        return Err(ApiError::bad("invalid email".into()));
    }
    let (account, api_key) = match state.db.create_account(&email) {
        Ok(created) => created,
        Err(err) if err.contains("UNIQUE") => {
            return Err(ApiError::conflict("account already exists"));
        }
        Err(err) => return Err(ApiError::internal(err)),
    };
    Ok(Json(CreateAccountResponse {
        id: account.id,
        email: account.email,
        api_key,
    }))
}

async fn me(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Json<serde_json::Value>, ApiError> {
    let account = require_account(&state, &headers)?;
    Ok(Json(
        serde_json::json!({"id":account.id,"email":account.email,"active_key_id":account.active_key_id,"capabilities":{"live_kill":true}}),
    ))
}

async fn delete_account(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<StatusCode, ApiError> {
    let account = require_account(&state, &headers)?;
    if !state.db.delete_account(&account.id)? {
        return Err(ApiError::not_found("account not found"));
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn delete_key(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    let account = require_account(&state, &headers)?;
    match state.db.delete_key(&account.id, &id)? {
        db::Revoke::Missing => Err(ApiError::not_found("key not found")),
        db::Revoke::Last => Err(ApiError::bad("cannot revoke the last API key".into())),
        db::Revoke::Deleted => Ok(StatusCode::NO_CONTENT),
    }
}

#[derive(Deserialize)]
struct CreateKey {
    name: String,
}

#[derive(Serialize)]
struct CreateKeyResponse {
    id: String,
    name: String,
    api_key: String,
}

async fn create_key(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    payload: Result<Json<CreateKey>, axum::extract::rejection::JsonRejection>,
) -> Result<Json<CreateKeyResponse>, ApiError> {
    let Json(body) = payload.map_err(|_| ApiError::bad("invalid request body".into()))?;
    let account = require_account(&state, &headers)?;
    let name = body.name.trim();
    if name.is_empty() || name.len() > 80 {
        return Err(ApiError::bad("invalid key name".into()));
    }
    let (row, api_key) = state.db.create_key(&account.id, name)?;
    Ok(Json(CreateKeyResponse {
        id: row.id,
        name: row.name,
        api_key,
    }))
}

#[derive(Serialize)]
struct KeysResponse {
    keys: Vec<ApiKeyRow>,
}

async fn list_keys(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Json<KeysResponse>, ApiError> {
    let account = require_account(&state, &headers)?;
    Ok(Json(KeysResponse {
        keys: state.db.list_keys(&account.id)?,
    }))
}

#[derive(Deserialize)]
struct CreateRun {
    /// Base64-encoded wasm bytes. Prefer this for binary modules.
    #[serde(default)]
    wasm_base64: Option<String>,
    /// WAT or raw wasm text for small demos.
    #[serde(default)]
    wasm_text: Option<String>,
    #[serde(default = "default_entry")]
    entry: String,
    #[serde(default)]
    args: Vec<String>,
    fuel: Option<u64>,
    memory_bytes: Option<usize>,
    wall_ms: Option<u64>,
    #[serde(default)]
    dirs: Vec<String>,
    #[serde(default)]
    net: Vec<String>,
    #[serde(default)]
    env: Vec<String>,
    /// When false, return the run id immediately and finish in the background
    /// so `POST /v1/runs/{id}/kill` can fire while the guest is live.
    #[serde(default = "default_wait")]
    wait: bool,
}

fn default_entry() -> String {
    "_start".into()
}

fn default_wait() -> bool {
    true
}

#[derive(Serialize)]
struct CreateRunResponse {
    id: String,
    status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    report: Option<Report>,
}

async fn create_run(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    payload: Result<Json<CreateRun>, axum::extract::rejection::JsonRejection>,
) -> Result<Json<CreateRunResponse>, ApiError> {
    let Json(body) = payload.map_err(|_| ApiError::bad("invalid request body".into()))?;
    let account = require_account(&state, &headers)?;
    if state.exposed && !(body.dirs.is_empty() && body.net.is_empty() && body.env.is_empty()) {
        return Err(ApiError::forbidden("host grants disabled"));
    }
    if body.entry.is_empty()
        || body.entry.len() > 256
        || body.entry.contains('\0')
        || body.args.len() > 64
        || body.args.iter().any(|a| a.len() > 4096 || a.contains('\0'))
    {
        return Err(ApiError::bad("invalid entry or arguments".into()));
    }
    let wasm = decode_wasm(&body)?;
    let defaults = Limits::default();
    let mut limits = Limits {
        fuel: body.fuel.unwrap_or(defaults.fuel),
        memory_bytes: body.memory_bytes.unwrap_or(defaults.memory_bytes),
        wall_time: body
            .wall_ms
            .map(Duration::from_millis)
            .unwrap_or(defaults.wall_time),
        ..defaults
    };
    if state.exposed {
        limits.fuel = limits.fuel.min(defaults.fuel);
        limits.wall_time = limits.wall_time.min(defaults.wall_time);
        limits.memory_bytes = limits.memory_bytes.min(defaults.memory_bytes);
    }
    let mut grants = Grants::default();
    for spec in &body.dirs {
        grants
            .dirs
            .push(DirGrant::parse(spec).map_err(|e| ApiError::bad(e.to_string()))?);
    }
    for spec in &body.net {
        grants
            .net
            .push(NetGrant::parse(spec).map_err(|e| ApiError::bad(e.to_string()))?);
    }
    for spec in &body.env {
        grants
            .env
            .push(EnvGrant::parse(spec).map_err(|e| ApiError::bad(e.to_string()))?);
    }
    let entry = if body.entry == "_start" {
        let mut args = body.args;
        if args.is_empty() {
            args.push("guest".into());
        }
        Entry::Command { args }
    } else {
        Entry::Export(body.entry.clone())
    };

    grants
        .validate()
        .map_err(|_| ApiError::bad("invalid grants".into()))?;
    if let Some(url) = &state.keywarden_url {
        preflight_keywarden(url, &account.id, &body.entry).await?;
    }
    let slot = state
        .workers
        .clone()
        .try_acquire_owned()
        .map_err(|_| ApiError {
            status: StatusCode::TOO_MANY_REQUESTS,
            message: "workers busy".into(),
        })?;
    let id = Uuid::new_v4().to_string();
    let kill = state.engine.kill_handle();
    let request = RunRequest {
        wasm,
        entry,
        limits,
        grants,
        args: vec![],
    };
    // No await between insertion and handing execution to the independent supervisor.
    let mut guard = state.inflight.lock().await;
    state
        .db
        .insert_run(&id, &account.id, "running", 0, 0, "{}")?;
    guard.insert(id.clone(), kill.clone());
    drop(guard);
    let run_id = id.clone();
    let job = tokio::spawn(async move {
        let _slot = slot;
        let engine = state.engine.clone();
        let outcome =
            tokio::task::spawn_blocking(move || engine.execute_with(request, &kill)).await;
        state.inflight.lock().await.remove(&run_id);
        let (status,duration,fuel,json)=match &outcome{
       Ok(Ok(report))=>(status_kind(&report.status),report.duration_ms,report.fuel_used,serde_json::to_string(report).map_err(|e|ApiError::internal(e.to_string()))?),
       _=>("rejected",0,0,serde_json::json!({"schema_version":1,"status":{"kind":"rejected","message":"execution failed"}}).to_string())
     };
        for attempt in 0..3 {
            match state
                .db
                .update_run(&run_id, &account.id, status, duration, fuel, &json)
            {
                Ok(()) => break,
                Err(_) if attempt < 2 => tokio::time::sleep(Duration::from_millis(50)).await,
                Err(e) => {
                    tracing::error!(%run_id,"terminal update failed");
                    return Err(ApiError::internal(e));
                }
            }
        }
        match outcome {
            Ok(Ok(report)) => Ok(Json(CreateRunResponse {
                id: run_id,
                status: status.into(),
                report: Some(report),
            })),
            Ok(Err(_)) => Err(ApiError::bad("execution rejected".into())),
            Err(e) => Err(ApiError::internal(e.to_string())),
        }
    });
    if body.wait {
        job.await.map_err(|e| ApiError::internal(e.to_string()))?
    } else {
        Ok(Json(CreateRunResponse {
            id,
            status: "running".into(),
            report: None,
        }))
    }
}

#[derive(Serialize)]
struct RunsResponse {
    runs: Vec<RunRow>,
}

async fn list_runs(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Json<RunsResponse>, ApiError> {
    let account = require_account(&state, &headers)?;
    Ok(Json(RunsResponse {
        runs: state.db.list_runs(&account.id)?,
    }))
}

#[derive(Serialize)]
struct GetRunResponse {
    id: String,
    status: String,
    report: serde_json::Value,
}

async fn get_run(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<GetRunResponse>, ApiError> {
    let account = require_account(&state, &headers)?;
    let row = state
        .db
        .get_run(&account.id, &id)?
        .ok_or_else(|| ApiError::not_found("run not found"))?;
    let report: serde_json::Value =
        serde_json::from_str(&row.report_json).unwrap_or(serde_json::json!({}));
    Ok(Json(GetRunResponse {
        id: row.id,
        status: row.status,
        report,
    }))
}

async fn kill_run(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    let account = require_account(&state, &headers)?;
    // Check ownership before the in-memory map so one account cannot stop
    // another account's run by guessing its id. The database lock is not
    // taken while `inflight` is held.
    if state.db.get_run(&account.id, &id)?.is_none() {
        return Err(ApiError::not_found("run not found"));
    }
    let guard = state.inflight.lock().await;
    if let Some(kill) = guard.get(&id) {
        kill.kill();
        Ok(StatusCode::ACCEPTED)
    } else {
        Err(ApiError::not_found("run not in flight"))
    }
}

fn valid_email(email: &str) -> bool {
    email.len() <= 320
        && email.matches('@').count() == 1
        && !email.starts_with('@')
        && !email.ends_with('@')
        && !email.contains(char::is_whitespace)
}

fn decode_wasm(body: &CreateRun) -> Result<Vec<u8>, ApiError> {
    let bytes = if let Some(b64) = &body.wasm_base64 {
        use base64::Engine as _;
        base64::engine::general_purpose::STANDARD
            .decode(b64)
            .map_err(|err| ApiError::bad(format!("wasm_base64: {err}")))?
    } else if let Some(text) = &body.wasm_text {
        text.as_bytes().to_vec()
    } else {
        return Err(ApiError::bad("provide wasm_base64 or wasm_text".into()));
    };
    if bytes.is_empty() {
        return Err(ApiError::bad("module is empty".into()));
    }
    if bytes.len() > Limits::default().max_module_bytes {
        return Err(ApiError::bad("module exceeds 32 MiB".into()));
    }
    Ok(bytes)
}

fn status_kind(status: &Status) -> &'static str {
    match status {
        Status::Success => "success",
        Status::FuelExhausted => "fuel_exhausted",
        Status::MemoryLimited => "memory_limited",
        Status::TimedOut => "timed_out",
        Status::Killed => "killed",
        Status::Trapped { .. } => "trapped",
        Status::Rejected { .. } => "rejected",
    }
}

fn require_account(state: &AppState, headers: &HeaderMap) -> Result<Account, ApiError> {
    let raw = headers
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| ApiError::unauthorized("missing Authorization"))?;
    let token = raw
        .strip_prefix("Bearer ")
        .or_else(|| raw.strip_prefix("bearer "))
        .unwrap_or(raw)
        .trim();
    state
        .db
        .account_for_key(token)?
        .ok_or_else(|| ApiError::unauthorized("invalid API key"))
}

struct ApiError {
    status: StatusCode,
    message: String,
}

impl ApiError {
    fn bad(message: String) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            message,
        }
    }
    fn unauthorized(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::UNAUTHORIZED,
            message: message.into(),
        }
    }
    fn forbidden(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::FORBIDDEN,
            message: message.into(),
        }
    }
    fn not_found(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::NOT_FOUND,
            message: message.into(),
        }
    }
    fn conflict(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::CONFLICT,
            message: message.into(),
        }
    }
    fn unavailable() -> Self {
        Self {
            status: StatusCode::SERVICE_UNAVAILABLE,
            message: "service unavailable".into(),
        }
    }
    fn internal(_message: impl Into<String>) -> Self {
        tracing::error!("internal service failure");
        Self {
            status: StatusCode::INTERNAL_SERVER_ERROR,
            message: "internal service failure".into(),
        }
    }
}

impl From<String> for ApiError {
    fn from(message: String) -> Self {
        ApiError::internal(message)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.status, self.message).into_response()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Body;
    use axum::http::Request;
    use http_body_util::BodyExt;
    use tower::ServiceExt;

    fn test_state(limit: u32) -> Arc<AppState> {
        let dir = std::env::temp_dir().join(format!(
            "boxwren-server-test-{}-{}",
            std::process::id(),
            Uuid::new_v4()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let db = Db::open(&dir.join("test.sqlite")).unwrap();
        Arc::new(AppState {
            db,
            engine: boxwren::Engine::new().unwrap(),
            inflight: Mutex::new(HashMap::new()),
            exposed: false,
            enrollment: None,
            workers: Arc::new(tokio::sync::Semaphore::new(4)),
            keywarden_url: None,
            limiter: RateLimiter::new(limit, Duration::from_secs(60)),
        })
    }

    async fn body_string(res: Response) -> String {
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        String::from_utf8(bytes.to_vec()).unwrap()
    }

    #[test]
    fn port_overrides_listen_addr() {
        let configured: SocketAddr = "127.0.0.1:8787".parse().unwrap();
        assert_eq!(
            listen_addr(configured, Some("8787")),
            "0.0.0.0:8787".parse().unwrap()
        );
        assert_eq!(listen_addr(configured, None), configured);
        assert_eq!(listen_addr(configured, Some("")), configured);
        assert_eq!(listen_addr(configured, Some("nope")), configured);
        assert_eq!(listen_addr(configured, Some("0")), configured);
    }

    #[tokio::test]
    async fn healthz_ok() {
        let app = build_app(test_state(100), &parse_cors_origins(None));
        let res = app
            .oneshot(
                Request::builder()
                    .uri("/healthz")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        assert_eq!(
            res.headers().get("x-content-type-options").unwrap(),
            "nosniff"
        );
        assert_eq!(res.headers().get("x-frame-options").unwrap(), "DENY");
        assert_eq!(res.headers().get("referrer-policy").unwrap(), "no-referrer");
        assert_eq!(body_string(res).await, "ok");
    }

    #[tokio::test]
    async fn rate_limit_blocks_burst_on_v1() {
        let state = test_state(2);
        let app = build_app(state, &parse_cors_origins(None));

        for i in 0..2 {
            let res = app
                .clone()
                .oneshot(
                    Request::builder()
                        .method("POST")
                        .uri("/v1/accounts")
                        .header("content-type", "application/json")
                        .body(Body::from(format!(r#"{{"email":"u{i}@example.com"}}"#)))
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(res.status(), StatusCode::OK, "request {i}");
        }

        let res = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/v1/accounts")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"email":"blocked@example.com"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::TOO_MANY_REQUESTS);
        assert!(body_string(res).await.contains("rate limit"));
    }

    #[tokio::test]
    async fn cors_reflects_allowlisted_origin() {
        let origins = parse_cors_origins(Some("http://localhost:3000"));
        let app = build_app(test_state(100), &origins);
        let res = app
            .oneshot(
                Request::builder()
                    .method("OPTIONS")
                    .uri("/v1/me")
                    .header("origin", "http://localhost:3000")
                    .header("access-control-request-method", "GET")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        let allow = res
            .headers()
            .get("access-control-allow-origin")
            .and_then(|v| v.to_str().ok());
        assert_eq!(allow, Some("http://localhost:3000"));
    }

    #[test]
    fn rate_limit_keys_do_not_collapse_long_bearer_tokens() {
        let shared = "x".repeat(41);
        let mut first = HeaderMap::new();
        first.insert(
            axum::http::header::AUTHORIZATION,
            HeaderValue::from_str(&format!("Bearer {shared}AAA")).unwrap(),
        );
        let mut second = HeaderMap::new();
        second.insert(
            axum::http::header::AUTHORIZATION,
            HeaderValue::from_str(&format!("Bearer {shared}BBB")).unwrap(),
        );
        assert_ne!(rate_limit_key(&first), rate_limit_key(&second));
        assert_eq!(rate_limit_key(&HeaderMap::new()), "anon");
    }

    #[tokio::test]
    async fn last_api_key_cannot_be_revoked() {
        let app = build_app(test_state(100), &parse_cors_origins(None));
        let key = create_account_key(&app, "last@example.com").await;
        let listed = send(&app, "GET", "/v1/keys", Some(&key), "").await;
        let body: serde_json::Value = serde_json::from_str(&body_string(listed).await).unwrap();
        let id = body["keys"][0]["id"].as_str().unwrap();
        let denied = send(&app, "DELETE", &format!("/v1/keys/{id}"), Some(&key), "").await;
        assert_eq!(denied.status(), StatusCode::BAD_REQUEST);
        assert!(body_string(denied).await.contains("last API key"));
        let me = send(&app, "GET", "/v1/me", Some(&key), "").await;
        assert_eq!(me.status(), StatusCode::OK);
    }

    async fn send(
        app: &Router,
        method: &str,
        uri: &str,
        token: Option<&str>,
        body: &str,
    ) -> Response {
        let mut builder = Request::builder().method(method).uri(uri);
        if !body.is_empty() || method == "POST" {
            builder = builder.header("content-type", "application/json");
        }
        if let Some(token) = token {
            builder = builder.header("authorization", format!("Bearer {token}"));
        }
        app.clone()
            .oneshot(builder.body(Body::from(body.to_string())).unwrap())
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn rejects_a_bad_email_and_a_duplicate() {
        let app = build_app(test_state(100), &parse_cors_origins(None));
        let bad = send(
            &app,
            "POST",
            "/v1/accounts",
            None,
            r#"{"email":"not-an-email"}"#,
        )
        .await;
        assert_eq!(bad.status(), StatusCode::BAD_REQUEST);

        let created = send(
            &app,
            "POST",
            "/v1/accounts",
            None,
            r#"{"email":" Person@Example.com "}"#,
        )
        .await;
        assert_eq!(created.status(), StatusCode::OK);
        let created: serde_json::Value = serde_json::from_str(&body_string(created).await).unwrap();
        assert_eq!(created["email"], "person@example.com");

        let again = send(
            &app,
            "POST",
            "/v1/accounts",
            None,
            r#"{"email":"person@example.com"}"#,
        )
        .await;
        assert_eq!(again.status(), StatusCode::CONFLICT);
    }

    #[tokio::test]
    async fn invalid_payloads_and_worker_saturation_do_not_persist_runs() {
        let state = test_state(100);
        let app = build_app(state.clone(), &[]);
        for input in ["null", r#"{"email":3}"#, r#"{"email":"a@b@c"}"#] {
            assert_eq!(
                send(&app, "POST", "/v1/accounts", None, input)
                    .await
                    .status(),
                StatusCode::BAD_REQUEST
            );
        }
        let key = create_account_key(&app, "user@example.org").await;
        let who = send(&app, "GET", "/v1/me", Some(&key), "").await;
        assert!(who.headers().contains_key("x-request-id"));
        let owner: serde_json::Value = serde_json::from_str(&body_string(who).await).unwrap();
        assert_eq!(owner["capabilities"]["live_kill"], true);
        assert!(owner["active_key_id"].is_string());
        let _busy = state.workers.acquire_many(4).await.unwrap();
        let response = send(
            &app,
            "POST",
            "/v1/runs",
            Some(&key),
            r#"{"wasm_text":"(module)"}"#,
        )
        .await;
        assert_eq!(response.status(), StatusCode::TOO_MANY_REQUESTS);
        assert!(state.inflight.lock().await.is_empty());
        assert!(
            state
                .db
                .list_runs(owner["id"].as_str().unwrap())
                .unwrap()
                .is_empty()
        );
    }

    #[tokio::test]
    async fn configured_offline_policy_stops_execution() {
        let mut state = test_state(100);
        Arc::get_mut(&mut state).unwrap().keywarden_url = Some("http://127.0.0.1:0".into());
        let app = build_app(state.clone(), &[]);
        let key = create_account_key(&app, "policy@example.org").await;
        let response = send(
            &app,
            "POST",
            "/v1/runs",
            Some(&key),
            r#"{"wasm_text":"(module)"}"#,
        )
        .await;
        assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
        assert!(state.inflight.lock().await.is_empty());
    }

    #[tokio::test]
    async fn run_returns_the_export_result() {
        let app = build_app(test_state(100), &parse_cors_origins(None));
        let key = create_account_key(&app, "runner@example.com").await;
        let res = send(
            &app,
            "POST",
            "/v1/runs",
            Some(&key),
            r#"{"wasm_text":"(module (func (export \"run\") (result i32) i32.const 2 i32.const 2 i32.add))","entry":"run"}"#,
        )
        .await;
        let status = res.status();
        let body: serde_json::Value = serde_json::from_str(&body_string(res).await).unwrap();
        assert_eq!(status, StatusCode::OK, "{body}");
        assert_eq!(body["status"], "success");
        assert_eq!(body["report"]["return_value"], 4);
    }

    #[tokio::test]
    async fn one_account_cannot_kill_another_accounts_run() {
        let app = build_app(test_state(100), &parse_cors_origins(None));
        let owner = create_account_key(&app, "owner@example.com").await;
        let other = create_account_key(&app, "other@example.com").await;
        let started = send(
            &app,
            "POST",
            "/v1/runs",
            Some(&owner),
            r#"{"wasm_text":"(module (func (export \"run\") (loop br 0)))","entry":"run","wait":false,"wall_ms":2000}"#,
        )
        .await;
        let status = started.status();
        let started: serde_json::Value = serde_json::from_str(&body_string(started).await).unwrap();
        assert_eq!(status, StatusCode::OK, "{started}");
        let id = started["id"].as_str().unwrap();

        let denied = send(
            &app,
            "POST",
            &format!("/v1/runs/{id}/kill"),
            Some(&other),
            "",
        )
        .await;
        assert_eq!(denied.status(), StatusCode::NOT_FOUND);

        let allowed = send(
            &app,
            "POST",
            &format!("/v1/runs/{id}/kill"),
            Some(&owner),
            "",
        )
        .await;
        assert_eq!(allowed.status(), StatusCode::ACCEPTED);

        let deadline = Instant::now() + Duration::from_secs(2);
        loop {
            let res = send(&app, "GET", &format!("/v1/runs/{id}"), Some(&owner), "").await;
            let body: serde_json::Value = serde_json::from_str(&body_string(res).await).unwrap();
            if body["status"] == "killed" {
                break;
            }
            assert!(Instant::now() < deadline, "run stayed {}", body["status"]);
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    }

    async fn create_account_key(app: &Router, email: &str) -> String {
        let res = send(
            app,
            "POST",
            "/v1/accounts",
            None,
            &format!(r#"{{"email":"{email}"}}"#),
        )
        .await;
        let status = res.status();
        let body: serde_json::Value = serde_json::from_str(&body_string(res).await).unwrap();
        assert_eq!(status, StatusCode::OK, "{body}");
        body["api_key"].as_str().unwrap().to_string()
    }
}
