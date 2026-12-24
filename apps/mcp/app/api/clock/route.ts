import { look } from "../../../clock/look";
import { jobs } from "../../../jobs";

/** Shorter than a look holds a job for, so no job is ever run by two. */
export const maxDuration = 300;
// Or Next.js could answer from a look that it made while building.
export const dynamic = "force-dynamic";

/**
 * Vercel calls this every 15 minutes: see vercel.json. Anybody else can too,
 * so it does nothing but what's due, and answers nothing.
 */
export async function GET(): Promise<Response> {
  await look(jobs);
  return new Response(null, { status: 204 });
}
