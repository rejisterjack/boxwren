export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function authHeaders(token: string) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  return headers;
}
export async function call(url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, cache: "no-store" });
  if (!res.ok)
    throw new HttpError(
      res.status,
      res.status >= 500
        ? "Service unavailable. Please retry."
        : (await res.text()).slice(0, 180) || "Request failed",
    );
  const body = await res.text();
  return body ? JSON.parse(body) : null;
}
