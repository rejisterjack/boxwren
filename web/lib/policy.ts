export async function admission(account_id: string, entry: string) {
  const url = process.env.KEYWARDEN_URL?.trim();
  if (!url) return 200;
  const start = Date.now();
  let status = 503;
  try {
    const r = await fetch(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(1000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "boxwren.run", account_id, entry }),
    });
    status = r.ok ? 200 : [401, 403].includes(r.status) ? 403 : 503;
    await r.body?.cancel();
  } catch {
    status = 503;
  }
  console.info(JSON.stringify({ event: "admission", status, duration_ms: Date.now() - start }));
  return status;
}
