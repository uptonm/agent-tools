/** Only complete statements with no action for the owner belong in Decided. */
const UPDATE_SENTENCES = [
  /^(?:ok|okay|thanks|thank you|noted|understood|acknowledged|received|got it|will do)$/u,
  /^(?:thanks|thank you) for (?:(?:the|your) (?:approval|answer)|confirming|approving)$/u,
  /^(?:continuing|i received (?:it|the approval|your answer))$/u,
  /^i(?:'m| am| will|'ll) (?:continue|continuing|keep going|keep working|working|proceed|proceeding)(?: (?:on (?:it|this|the task)|with (?:it|the task)))?(?: now)?$/u,
  /^(?:(?:i'm |i am )?still working(?: on it)?|in progress|waiting for (?:ci|(?:the )?(?:pr checks|checks|tests)))$/u,
  /^i(?:'ll| will) run (?:the )?(?:full suite|tests|checks)(?: now)?$/u,
  /^(?:the )?(?:ci|(?:pr )?checks|tests|build) (?:is |are )?(?:(?:still )?running|in progress|pending|passed|finished|complete)$/u,
  /^(?:the )?(?:pull request|pr) is (?:open|up)$/u,
  /^fixed(?:,? (?:watching|waiting for) (?:the )?(?:pr checks|checks|tests))?$/u,
  /^watching (?:the )?(?:pr checks|checks|tests)$/u,
  /^t3 code will wake me when (?:they|the checks|the tests) finish$/u,
];

/** Every sentence has to match. A note can also contain a request in its next sentence. */
export function isOwnerUpdate(text: string): boolean {
  const sentences = text
    .trim()
    .toLowerCase()
    .replaceAll("’", "'")
    .replace(/^(?:fyi|status(?: update)?):\s*/u, "")
    .split(/,|[.!](?:\s+|$)|\r?\n/u)
    .map((sentence) => sentence.trim().replace(/\s+/gu, " "))
    .filter(Boolean);
  return (
    sentences.length > 0 &&
    sentences.every((sentence) =>
      UPDATE_SENTENCES.some((allowed) => allowed.test(sentence)),
    )
  );
}
