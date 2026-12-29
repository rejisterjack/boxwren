import { db, sha256 } from "../../../../lib/db";
import { endpoint } from "../../../../lib/telemetry";
import { sameSite, cookie, setCookie, sessionName } from "../../../../lib/session";
export const POST = endpoint(async (req: Request) => {
  if (!sameSite(req)) return new Response(null, { status: 403 });
  const token = cookie(req, sessionName);
  if (token) await db()`DELETE FROM sessions WHERE digest=${sha256(token)}`;
  return new Response(null, { status: 204, headers: { "set-cookie": setCookie(sessionName, "", 0) } });
});
