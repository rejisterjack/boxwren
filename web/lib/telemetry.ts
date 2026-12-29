import { randomUUID } from "node:crypto";
export function endpoint<T extends unknown[]>(handler: (...args: T) => Promise<Response>) {
  return async (...args: T) => {
    const id = randomUUID(),
      start = Date.now();
    let response: Response;
    try {
      response = await handler(...args);
    } catch {
      response = new Response("service unavailable", { status: 503 });
    }
    response.headers.set("x-request-id", id);
    response.headers.set("cache-control", "no-store");
    console.info(JSON.stringify({ id, status: response.status, duration_ms: Date.now() - start }));
    return response;
  };
}
