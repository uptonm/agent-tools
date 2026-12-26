import { listWaiting as waitingRequests } from "../approvals/look";
import {
  type LookedUp,
  type Unreadable,
  listWaiting as waitingDecisions,
} from "../decisions/look";

export type Request = Awaited<ReturnType<typeof waitingRequests>>[number];

/** One thing that needs the owner. Its page is `/approvals/<id>`, whichever it is. */
export type Waiting =
  | { readonly id: string; readonly request: Request }
  | { readonly id: string; readonly decision: LookedUp | Unreadable };

/**
 * Everything that needs the owner, in one order. Requests come first, because
 * an agent waits for each and their time runs out. Then decisions, by kind.
 * What's over is left out and ended, unless it's for an agent that only looks.
 */
export async function listWaiting(
  userId: string,
  how: { readonly onlyLooks?: boolean } = {},
): Promise<Waiting[]> {
  const [requests, decisions] = await Promise.all([
    waitingRequests(userId, how),
    waitingDecisions(userId, how),
  ]);
  return [
    ...requests.map((request) => ({ id: request.id, request })),
    ...decisions.map((decision) => ({ id: decision.id, decision })),
  ];
}
