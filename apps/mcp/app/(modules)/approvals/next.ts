import { listWaiting, type Waiting } from "../../../inbox/list";
import { attempt } from "../../../server/attempt";

/** Open the first remaining request that can take an answer. The receipt is the fallback. */
export async function nextApproval(userId: string, answered: string) {
  let waiting: Waiting[] = [];
  await attempt(async () => {
    waiting = await listWaiting(userId);
  }, "Finding the next approval");
  const next = waiting.find((item) => {
    if (item.id === answered) return false;
    if ("request" in item) return true;
    const { decision } = item;
    return (
      !decision.isUnreadable &&
      (decision.can.yes || decision.can.no || decision.can.choose)
    );
  });
  return next
    ? `/approvals/${next.id}?answered=${answered}`
    : `/approvals/${answered}`;
}
