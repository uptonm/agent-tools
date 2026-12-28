import { InlineAlert } from "@agent-tools/design-kit";
import { SourceChecked } from "../../../frame/freshness";
import { checkSpecs } from "../../../repo-texts/specs";
import { attempt } from "../../../server/attempt";

/** Asks GitHub what's new, sharing the polling interval across open tabs. */
export async function lookNow(userId: string) {
  let checkedAt: number | undefined;
  const looked = await attempt(async () => {
    checkedAt = (await checkSpecs(userId, { isLive: true })).checkedAt;
  }, "A look at GitHub");
  return looked.ok ? { checkedAt } : { problem: looked.error.message };
}

/**
 * Next to what the copy has, which is there at once. When GitHub has something
 * newer, the page version changes and the frame can refresh it.
 */
export async function LookAgain({ userId }: { userId: string }) {
  const { problem, checkedAt } = await lookNow(userId);
  if (problem)
    return (
      <InlineAlert tone="warning" title="This may be out of date">
        {problem}
      </InlineAlert>
    );
  if (checkedAt !== undefined)
    return <SourceChecked source="GitHub" at={checkedAt} />;
}
