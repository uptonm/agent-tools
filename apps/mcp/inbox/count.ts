import { countWaiting as countRequests } from "../approvals/count";
import { countWaiting as countDecisions } from "../decisions/look";

/** The number in the navigation: how many things need the owner. */
export async function countWaiting(userId: string): Promise<number> {
  const counts = await Promise.all([
    countRequests(userId),
    countDecisions(userId),
  ]);
  return counts.reduce((sum, count) => sum + count, 0);
}
