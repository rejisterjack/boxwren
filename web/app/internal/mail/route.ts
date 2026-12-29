import { db } from "../../../lib/db";
import { mailEnabled } from "../../../lib/session";
import { endpoint } from "../../../lib/telemetry";
export const dynamic = "force-dynamic";
export const GET = endpoint(async (req: Request) => {
  if (!mailEnabled() || req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET)
    return new Response(null, { status: 403 });
  const sql = db();
  const jobs = await sql`UPDATE notices SET attempts=attempts+1,due=now()+interval '10 minutes' WHERE id IN
 (SELECT id FROM notices WHERE due<=now() AND attempts<5 ORDER BY id LIMIT 5 FOR UPDATE SKIP LOCKED) RETURNING id,account_id,kind,attempts`;
  await Promise.all(
    jobs.map(async (job) => {
      const [owner] = await sql`SELECT verified_email FROM identities WHERE account_id=${job.account_id}`;
      if (!owner) return;
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          signal: AbortSignal.timeout(5000),
          headers: {
            authorization: "Bearer " + process.env.RESEND_API_KEY,
            "content-type": "application/json",
            "idempotency-key": "boxwren-event-" + job.id,
          },
          body: JSON.stringify({
            from: process.env.MAIL_FROM,
            to: [owner.verified_email],
            subject: "Boxwren · " + job.kind,
            text: "Account update — " + job.kind + ". Review your credentials in the Boxwren dashboard.",
          }),
        });
        if (!response.ok) throw new Error();
        await sql`DELETE FROM notices WHERE id=${job.id}`;
      } catch {
        console.error(JSON.stringify({ event: "mail_failure", exhausted: Number(job.attempts) >= 5 }));
      }
    }),
  );
  return Response.json({ processed: jobs.length });
});
