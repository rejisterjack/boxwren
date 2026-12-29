"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState, useRef } from "react";
import { authHeaders, call, HttpError } from "../../lib/dashboard-client";
import Link from "next/link";

type Account = {
  id: string;
  email: string;
  active_key_id: string | null;
  capabilities?: { live_kill: boolean };
  verified?: boolean;
  subscription?: string;
};
type ApiKey = { id: string; name: string; prefix: string; created_at: string };
type RunRow = {
  id: string;
  status: string;
  duration_ms: number;
  fuel_used: number;
  created_at: string;
};

const API = process.env.NEXT_PUBLIC_BOXWREN_API_URL?.replace(/\/$/, "") || "";

function formatDate(isoOrString: string): string {
  try {
    const d = new Date(isoOrString);
    if (isNaN(d.getTime())) return isoOrString;
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return isoOrString;
  }
}

export default function DashboardPage() {
  const [token, setToken] = useState("");
  const [draftKey, setDraftKey] = useState("");
  const [email, setEmail] = useState("you@example.com");
  const [account, setAccount] = useState<Account | null>(null);
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);
  const [wat, setWat] = useState(`(module
  (func (export "run") (result i32)
    i32.const 2
    i32.const 2
    i32.add))`);

  const [busy, setBusy] = useState(false);
  const [pendingKill, setPendingKill] = useState("");
  const [session, setSession] = useState(false);
  const [options, setOptions] = useState({ oauth: false, billing: false, mail: false });
  const generation = useRef(0),
    version = useRef(0),
    selection = useRef(0),
    locked = useRef(false);
  const active = !!token || session;
  const headers = useMemo(() => authHeaders(token), [token]);
  const reset = useCallback(() => {
    generation.current++;
    version.current++;
    selection.current++;
    setToken("");
    setAccount(null);
    setNewKey(null);
    setDraftKey("");
    setSession(false);
    setRuns([]);
    setKeys([]);
    setReport("");
    setSelected(null);
    setPendingKill("");
    setError("");
    window.localStorage.removeItem("boxwren_api_key");
  }, []);
  const failed = useCallback(
    (e: unknown) => {
      if (e instanceof HttpError && e.status === 401) reset();
      setError(e instanceof HttpError ? e.message : "Request failed. Please try again.");
    },
    [reset],
  );
  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      if (!active) return;
      const v = ++version.current;
      try {
        const [owner, list, history] = await Promise.all(
          ["me", "keys", "runs"].map((path) => call(API + "/v1/" + path, { headers, signal })),
        );
        if (signal?.aborted || v !== version.current) return;
        setAccount(owner);
        setKeys(list.keys);
        setRuns(history.runs);
        setPendingKill((id) =>
          history.runs.some((r: RunRow) => r.id === id && r.status === "running") ? id : "",
        );
      } catch (e) {
        if (!signal?.aborted && v === version.current) failed(e);
      }
    },
    [active, headers, failed],
  );
  useEffect(() => {
    const ctrl = new AbortController();
    if (!API)
      call("/v1/options", { signal: ctrl.signal })
        .then(setOptions)
        .catch(() => {});
    const saved = localStorage.getItem("boxwren_api_key") || "";
    const returning = !API && new URLSearchParams(location.search).has("signed_in");
    if (returning) history.replaceState(null, "", "/dashboard");
    const candidate = returning ? "" : saved;
    const gen = generation.current;
    if (candidate || !API)
      call(API + "/v1/me", { headers: authHeaders(candidate), signal: ctrl.signal })
        .then((owner) => {
          if (ctrl.signal.aborted || gen !== generation.current) return;
          if (returning) localStorage.removeItem("boxwren_api_key");
          setAccount(owner);
          setToken(candidate);
          setSession(!candidate);
        })
        .catch((e) => {
          if (!ctrl.signal.aborted && gen === generation.current && (candidate || returning)) failed(e);
        });
    function sync(e: StorageEvent) {
      if (e.key === "boxwren_api_key" || e.key === "boxwren_logout") location.reload();
    }
    window.addEventListener("storage", sync);
    return () => {
      ctrl.abort();
      window.removeEventListener("storage", sync);
    };
  }, [failed]);
  useEffect(() => {
    const ctrl = new AbortController();
    void refresh(ctrl.signal);
    return () => {
      ctrl.abort();
    };
  }, [refresh]);

  const live = account?.capabilities?.live_kill === true;
  const polling = live && runs.some((r) => r.status === "running");
  useEffect(() => {
    if (!polling) return;
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let delay = 2000;
    const tick = async () => {
      try {
        const list = await call(API + "/v1/runs", { headers, signal: ctrl.signal });
        if (ctrl.signal.aborted) return;
        const current = list.runs.find((row: RunRow) => row.id === selected);
        if (current && current.status !== "running") {
          const detail = await call(API + "/v1/runs/" + current.id, { headers, signal: ctrl.signal });
          if (!ctrl.signal.aborted) setReport(JSON.stringify(detail.report, null, 2));
        }
        if (ctrl.signal.aborted) return;
        setRuns(list.runs);
        setPendingKill((id) =>
          list.runs.some((r: RunRow) => r.id === id && r.status === "running") ? id : "",
        );
        delay = 2000;
        if (!list.runs.some((r: RunRow) => r.status === "running")) {
          setPendingKill("");
          return;
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (e instanceof HttpError && e.status === 401) {
          failed(e);
          return;
        }
        delay = Math.min(30000, delay * 2);
      }
      timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, 2000);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [polling, headers, selected, failed]);
  async function act(work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
      locked.current = false;
    }
  }
  function useExistingKey(event: FormEvent) {
    event.preventDefault();
    const next = draftKey.trim();
    if (!next) return;
    void act(async () => {
      try {
        const owner = await call(API + "/v1/me", { headers: authHeaders(next) });
        if (account && owner.id !== account.id) {
          setError("Use a key for this account.");
          return;
        }
        generation.current++;
        setAccount(owner);
        setToken(next);
        setNewKey(null);
        setDraftKey("");
        setSession(false);
        localStorage.setItem("boxwren_api_key", next);
      } catch {
        setError("Could not validate this key. Check it and retry.");
      }
    });
  }
  function signup(event: FormEvent) {
    event.preventDefault();
    void act(async () => {
      const body = await call(API + "/v1/accounts", {
        method: "POST",
        headers,
        body: JSON.stringify({ email }),
      });
      generation.current++;
      setNewKey(body.api_key);
      setToken(body.api_key);
      localStorage.setItem("boxwren_api_key", body.api_key);
    });
  }
  function revokeKey(id: string) {
    return act(async () => {
      if (id === account?.active_key_id) {
        setError("Switch to another key before revoking this one.");
        return;
      }
      await call(API + "/v1/keys/" + id, { method: "DELETE", headers });
      setNewKey(null);
      await refresh();
    });
  }
  function deleteAccount() {
    if (window.confirm("Delete this account and all runs? This cannot be undone."))
      return act(async () => {
        await call(API + "/v1/me", { method: "DELETE", headers });
        reset();
      });
  }
  function createKey() {
    return act(async () => {
      const body = await call(API + "/v1/keys", {
        method: "POST",
        headers,
        body: JSON.stringify({ name: "dashboard" }),
      });
      setNewKey(body.api_key);
      await refresh();
    });
  }
  function runModule(event: FormEvent) {
    event.preventDefault();
    void act(async () => {
      setRunning(true);
      try {
        const body = await call(API + "/v1/runs", {
          method: "POST",
          headers,
          body: JSON.stringify({ wasm_text: wat, entry: "run", ...(live ? { wait: false } : {}) }),
        });
        selection.current++;
        setSelected(body.id);
        setReport(body.report ? JSON.stringify(body.report, null, 2) : "");
        if (body.status === "running")
          setRuns((rows) => [
            {
              id: body.id,
              status: "running",
              fuel_used: 0,
              duration_ms: 0,
              created_at: new Date().toISOString(),
            },
            ...rows,
          ]);
        else await refresh();
      } finally {
        setRunning(false);
      }
    });
  }
  async function openRun(id: string) {
    const v = ++selection.current;
    setSelected(id);
    setReport("");
    try {
      const row = await call(API + "/v1/runs/" + id, { headers });
      if (v === selection.current) setReport(JSON.stringify(row.report, null, 2));
    } catch (e) {
      if (v === selection.current) failed(e);
    }
  }
  function kill(id: string) {
    if (!live || pendingKill) return;
    void act(async () => {
      setPendingKill(id);
      try {
        await call(API + "/v1/runs/" + id + "/kill", { method: "POST", headers });
      } catch (e) {
        if (!(e instanceof HttpError && e.status === 404)) {
          setPendingKill("");
          throw e;
        }
      }
      await openRun(id);
      await refresh();
    });
  }
  async function copy(value: string, set: (b: boolean) => void) {
    try {
      await navigator.clipboard.writeText(value);
      set(true);
      setTimeout(() => set(false), 2000);
    } catch {
      setError("Clipboard unavailable. Select and copy the text manually.");
    }
  }
  function signout() {
    void act(async () => {
      if (!API && (session || options.oauth)) await call("/v1/auth/logout", { method: "POST" });
      reset();
      localStorage.setItem("boxwren_logout", String(Date.now()));
    });
  }
  function redirect(path: string) {
    void act(async () => {
      const { url } = await call(path, { headers, method: "POST" });
      location.assign(url);
    });
  }

  return (
    <div style={{ padding: "2.5rem 0" }}>
      {/* Dashboard Top Header */}
      <div style={{ marginBottom: "2rem" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "1rem",
          }}
        >
          <div>
            <span className="badge-kicker">Hosted Runtime Operator</span>
            <h1 className="section-title">Enclave Dashboard</h1>
            <p className="section-lead">
              Manage accounts, issue account-wide API keys, and inspect WebAssembly execution reports.
            </p>
          </div>
          <Link href="/" className="btn btn-ghost btn-sm">
            ← Back to Home
          </Link>
        </div>
      </div>

      {error ? (
        <div
          className="panel"
          style={{
            borderColor: "rgba(248, 113, 113, 0.4)",
            background: "rgba(248, 113, 113, 0.08)",
            marginBottom: "1.5rem",
          }}
        >
          <p style={{ color: "var(--status-kill)", fontFamily: "var(--font-mono)", fontSize: "0.85rem" }}>
            ⚠ {error}
          </p>
        </div>
      ) : null}

      {!active ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          {options.oauth && (
            <button className="btn btn-secondary" disabled={busy} onClick={() => redirect("/v1/auth/github")}>
              Sign in with GitHub
            </button>
          )}
          <form className="panel" onSubmit={signup} style={{ maxWidth: 440, width: "100%" }}>
            <h2>Authenticate with Enclave</h2>
            <p className="muted" style={{ fontSize: "0.85rem", marginBottom: "1.25rem" }}>
              Sign up with your email to generate a hosted tenant key or paste an existing key.
            </p>

            <div className="form-row">
              <label htmlFor="email">Operator Email</label>
              <input
                id="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                required
                placeholder="operator@company.com"
              />
            </div>

            <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: "100%" }}>
              Create Account &amp; Key
            </button>
          </form>
          <form
            className="panel"
            onSubmit={useExistingKey}
            style={{ maxWidth: 440, width: "100%", marginTop: "1rem" }}
          >
            <div className="form-row">
              <label htmlFor="token">Existing API Key</label>
              <input
                id="token"
                type="password"
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                placeholder="bw_…"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <button className="btn btn-secondary" type="submit" disabled={busy} style={{ width: "100%" }}>
              Use existing key
            </button>
          </form>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "2rem" }}>
          {/* Top Row: Account & Keys */}
          <div className="panel">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "1rem",
                marginBottom: "1rem",
              }}
            >
              <div>
                <h2>Active Operator Tenant</h2>
                <p className="muted" style={{ fontFamily: "var(--font-mono)", fontSize: "0.85rem" }}>
                  {account ? `${account.email} · ID: ${account.id}` : "Connecting to telemetry..."}
                </p>
              </div>
              <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  disabled={busy}
                  onClick={createKey}
                >
                  + Issue New API Key
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  type="button"
                  disabled={busy}
                  onClick={() => void deleteAccount()}
                >
                  Delete account
                </button>
                <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={signout}>
                  Sign Out
                </button>
              </div>
            </div>

            {!API && options.oauth && (
              <div className="cta-row">
                {account?.verified ? (
                  <span>Verified GitHub owner {options.mail ? "· security emails enabled" : ""}</span>
                ) : (
                  <button
                    disabled={busy}
                    className="btn btn-secondary"
                    onClick={() => redirect("/v1/auth/github")}
                  >
                    Link GitHub for recovery
                  </button>
                )}
                {session && options.billing && (
                  <>
                    <span>Plan · {account?.subscription || "free"}</span>
                    <button
                      className="btn btn-secondary"
                      disabled={busy}
                      onClick={() => redirect("/v1/billing/checkout")}
                    >
                      Test checkout
                    </button>
                    <button
                      className="btn btn-ghost"
                      disabled={busy}
                      onClick={() => redirect("/v1/billing/portal")}
                    >
                      Subscriptions and invoices
                    </button>
                  </>
                )}
                {session && <p>Issue a new API key above to recover access. Copy it before signing out.</p>}
              </div>
            )}
            {token && (
              <form onSubmit={useExistingKey} className="form-row">
                <label htmlFor="replacement">Switch keys before revoking your current key</label>
                <input
                  id="replacement"
                  type="password"
                  value={draftKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                  autoComplete="off"
                />
                <button disabled={busy} className="btn btn-secondary" type="submit">
                  Verify and switch
                </button>
              </form>
            )}
            {newKey ? (
              <div
                style={{
                  margin: "1rem 0",
                  padding: "0.85rem 1.25rem",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--brand-emerald-dim)",
                  border: "1px solid var(--border-glow)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "0.4rem",
                  }}
                >
                  <span className="badge-kicker">New API Key Issued</span>
                  <button
                    type="button"
                    onClick={() => void copy(newKey, setCopiedKey)}
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: "0.72rem", padding: "0.15rem 0.5rem" }}
                  >
                    {copiedKey ? "Copied ✓" : "Copy Key"}
                  </button>
                </div>
                <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginBottom: "0.5rem" }}>
                  Store this key safely; it will not be displayed again:
                </p>
                <code
                  style={{
                    display: "block",
                    padding: "0.5rem",
                    background: "var(--surface-void)",
                    borderRadius: "4px",
                    color: "var(--brand-emerald)",
                    fontFamily: "var(--font-mono)",
                    fontSize: "0.85rem",
                    wordBreak: "break-all",
                  }}
                >
                  {newKey}
                </code>
              </div>
            ) : null}

            <div style={{ overflowX: "auto" }}>
              <table className="table" style={{ marginTop: "1rem" }}>
                <thead>
                  <tr>
                    <th>Key Name</th>
                    <th>Prefix Identifier</th>
                    <th>Created At</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.id}>
                      <td className="font-semibold text-primary">{k.name}</td>
                      <td>
                        <code style={{ color: "var(--brand-emerald)" }}>{k.prefix}…</code>
                      </td>
                      <td className="muted" style={{ fontFamily: "var(--font-mono)", fontSize: "0.82rem" }}>
                        {formatDate(k.created_at)}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => void revokeKey(k.id)}
                          disabled={busy || keys.length <= 1 || k.id === account?.active_key_id}
                          title={keys.length <= 1 ? "Keep at least one key" : "Revoke this key"}
                        >
                          Revoke
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bottom Grid: Run WAT module & Runs Explorer */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 360px), 1fr))",
              gap: "2rem",
              minWidth: 0,
            }}
          >
            {/* Run Module Form */}
            <form className="panel" onSubmit={runModule}>
              <h2>Execute WebAssembly Module</h2>
              <p className="muted" style={{ fontSize: "0.85rem", marginBottom: "1rem" }}>
                Submit WebAssembly Text (WAT) or bytecode to the Wasmtime sandbox enforcer.
              </p>
              <div className="form-row">
                <label htmlFor="wat">WASM Text Format (WAT)</label>
                <textarea
                  id="wat"
                  rows={9}
                  value={wat}
                  onChange={(e) => setWat(e.target.value)}
                  disabled={running || busy}
                  style={{ fontFamily: "var(--font-mono)", fontSize: "0.82rem", lineHeight: "1.5" }}
                />
              </div>
              <button
                className="btn btn-primary"
                type="submit"
                disabled={running || busy}
                style={{ width: "100%" }}
              >
                {running ? "Executing inside Enclave…" : "Execute in Wasmtime →"}
              </button>
              <p className="muted" style={{ marginTop: "0.85rem", fontSize: "0.78rem", textAlign: "center" }}>
                🔒 Deny-by-default: Filesystem, network egress, and environment are locked.
              </p>
            </form>

            {/* Runs & Audit Log */}
            <div className="panel">
              <h2>Execution History</h2>
              <p className="muted" style={{ fontSize: "0.85rem", marginBottom: "1rem" }}>
                Select a run to view its deterministic Schema v1 JSON report.
              </p>
              <div
                style={{
                  maxHeight: 220,
                  overflowY: "auto",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--radius-sm)",
                  marginBottom: "1rem",
                }}
              >
                <table className="table">
                  <thead>
                    <tr>
                      <th>Run ID</th>
                      <th>Status</th>
                      <th>Fuel</th>
                      <th>Duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="muted" style={{ textAlign: "center", padding: "1.5rem" }}>
                          No runs recorded yet. Execute a WAT module to begin.
                        </td>
                      </tr>
                    ) : (
                      runs.map((r) => {
                        const isSuccess = r.status === "completed_ok" || r.status === "success";
                        const isKilled = r.status === "killed";
                        return (
                          <tr key={r.id}>
                            <td>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: "0.2rem 0.5rem", fontFamily: "var(--font-mono)" }}
                                onClick={() => void openRun(r.id)}
                              >
                                {selected === r.id ? "→ " : ""}
                                {r.id.slice(0, 8)}
                              </button>
                            </td>
                            <td>
                              <span
                                className={`badge ${
                                  isSuccess
                                    ? "badge-success"
                                    : isKilled
                                      ? "badge-killed"
                                      : "badge-permission_denied"
                                }`}
                              >
                                {r.status}
                              </span>
                              {live && r.status === "running" && (
                                <button
                                  disabled={busy || !!pendingKill}
                                  className="btn btn-ghost"
                                  onClick={() => kill(r.id)}
                                >
                                  Stop run
                                </button>
                              )}
                            </td>
                            <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem" }}>
                              {r.fuel_used}
                            </td>
                            <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem" }}>
                              {r.duration_ms} ms
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {report ? (
                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: "0.25rem",
                    }}
                  >
                    <span className="badge-kicker">Schema v1 JSON Audit</span>
                    <button
                      type="button"
                      onClick={() => void copy(report, setCopiedReport)}
                      className="btn btn-ghost btn-sm"
                      style={{ fontSize: "0.7rem", padding: "0.15rem 0.5rem" }}
                    >
                      {copiedReport ? "Copied ✓" : "Copy JSON"}
                    </button>
                  </div>
                  <pre
                    style={{
                      marginTop: "0.35rem",
                      padding: "0.85rem",
                      background: "var(--surface-void)",
                      border: "1px solid var(--border-subtle)",
                      borderRadius: "var(--radius-sm)",
                      maxHeight: "220px",
                      maxWidth: "100%",
                      overflow: "auto",
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                      fontSize: "0.78rem",
                      color: "var(--text-secondary)",
                      fontFamily: "var(--font-mono)",
                    }}
                  >
                    <code>{report}</code>
                  </pre>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
