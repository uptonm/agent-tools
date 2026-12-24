import { dailyJobs } from "../../../jobs";

/**
 * Vercel called this once a day, until `/api/clock` came. It stays for as long
 * as a version that still asks for it can be live.
 */
export async function GET(): Promise<Response> {
  const now = new Date();
  for (const job of dailyJobs) await job.run(now);
  return new Response(null, { status: 204 });
}
