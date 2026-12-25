import { look } from "../../../clock/look";
import { jobs } from "../../../jobs";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Vercel called this once a day, until `/api/clock` came. It stays for as long
 * as a version that still asks for it can be live, and does the same as that
 * one: a look, with the same limits.
 */
export async function GET(): Promise<Response> {
  await look(jobs);
  return new Response(null, { status: 204 });
}
