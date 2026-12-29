import { endpoint } from "../../../../../lib/telemetry";
import { gate, isAccount, requireAccount, text } from "../../../../../lib/api";

export const runtime = "nodejs";

async function handlePOST(request: Request) {
  const limited = await gate(request);
  if (limited) return limited;
  const account = await requireAccount(request);
  if (!isAccount(account)) return account;
  return text("live kill requires the local boxwren-server", 409);
}

export const POST = endpoint(handlePOST);
