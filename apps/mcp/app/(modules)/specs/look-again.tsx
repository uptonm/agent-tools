import { InlineAlert } from "@agent-tools/design-kit";
import { lookAtSpecs } from "../../../repo-texts/specs";
import { attempt } from "../../../server/attempt";

/** Asks GitHub what's new, unless somebody did in the last minute. */
export async function lookNow(userId: string) {
  const looked = await attempt(
    () => lookAtSpecs(userId, { isLive: true }),
    "A look at GitHub",
  );
  return looked.ok
    ? { hasNews: looked.output === true }
    : { hasNews: false, problem: looked.error.message };
}

/**
 * Next to what the copy has, which is there at once. When GitHub has something
 * newer, the page version changes and the frame can refresh it.
 */
export async function LookAgain({ userId }: { userId: string }) {
  const { problem } = await lookNow(userId);
  return (
    problem && (
      <InlineAlert tone="warning" title="This may be out of date">
        {problem}
      </InlineAlert>
    )
  );
}
