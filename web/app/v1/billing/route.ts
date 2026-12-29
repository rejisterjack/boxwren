import { billing } from "../../../lib/billing";
import { endpoint } from "../../../lib/telemetry";
export const GET = endpoint((req: Request) => billing(req, "status"));
