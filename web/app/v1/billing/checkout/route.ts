import { billing } from "../../../../lib/billing";
import { endpoint } from "../../../../lib/telemetry";
export const POST = endpoint((req: Request) => billing(req, "checkout"));
