import { tidyRequests } from "../../../db/approvals";
import { tidyMachineRequests } from "../../../db/machine-requests";

/**
 * Vercel calls this once a day: see vercel.json. Requests are also tidied
 * whenever one is used, so this is for when nobody does. Anyone may call it,
 * because it only deletes what is past its time.
 */
export async function GET(): Promise<Response> {
  await tidyRequests();
  await tidyMachineRequests();
  return new Response(null, { status: 204 });
}
