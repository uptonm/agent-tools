import { listWaiting as listRequests } from "../approvals/decide";
import { type LookedUp, listWaiting as listDecisions } from "../decisions/look";

type Request = Awaited<ReturnType<typeof listRequests>>[number];

/** One thing that needs the owner. Its page is `/approvals/<id>`, whichever it is. */
export type Waiting =
  | { readonly id: string; readonly request: Request }
  | { readonly id: string; readonly decision: LookedUp };

/**
 * Everything that needs the owner, in one order. Requests come first, because
 * an agent waits for each and their time runs out. Then decisions, by kind.
 */
export async function listWaiting(userId: string): Promise<Waiting[]> {
  const [requests, decisions] = await Promise.all([
    listRequests(userId),
    listDecisions(userId),
  ]);
  return [
    ...requests.map((request) => ({ id: request.id, request })),
    ...decisions.map((decision) => ({ id: decision.id, decision })),
  ];
}
