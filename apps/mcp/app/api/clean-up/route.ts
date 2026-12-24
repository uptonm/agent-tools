import { dailyJobs } from "../../../jobs";

/** Vercel calls this once a day: see vercel.json. */
export async function GET(): Promise<Response> {
  for (const run of dailyJobs) await run();
  return new Response(null, { status: 204 });
}
