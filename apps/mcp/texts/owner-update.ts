/** Only complete statements with no action for the owner belong in Decided. */
const UPDATE_SENTENCES = [
  /^(?:thanks|thank you|noted|understood|acknowledged|received|got it|will do)$/u,
  /^(?:(?:thanks|thank you|noted),? )?(?:received|acknowledged|continuing|i received (?:it|the approval|your answer)|i(?:'m| am| will|'ll) (?:continue|continuing|keep working|keep going))$/u,
  /^(?:still working(?: on it)?|in progress|waiting for (?:ci|(?:the )?(?:pr checks|checks|tests)))$/u,
  /^(?:the )?(?:ci|(?:pr )?checks|tests|build) (?:is |are )?(?:(?:still )?running|in progress|pending|passed|finished|complete)$/u,
  /^(?:the )?(?:pull request|pr) is (?:open|up)$/u,
  /^fixed(?:,? (?:watching|waiting for) (?:the )?(?:pr checks|checks|tests))?$/u,
  /^t3 code will wake me when (?:they|the checks|the tests) finish$/u,
];

/** An explicit task or question tool only accepts a short acknowledgment as an update. */
export const isAcknowledgment = (text: string): boolean =>
  /^(?:thanks(?:,? (?:received|noted))?|thank you|received|noted|acknowledged|understood|got it)[.!]?$/iu.test(
    text.trim(),
  );

/** Every sentence has to match. A note can also contain a request in its next sentence. */
export function isOwnerUpdate(text: string): boolean {
  const sentences = text
    .trim()
    .toLowerCase()
    .replaceAll("’", "'")
    .replace(/^(?:fyi|status(?: update)?):\s*/u, "")
    .split(/[.!](?:\s+|$)|\r?\n/u)
    .map((sentence) => sentence.trim().replace(/\s+/gu, " "))
    .filter(Boolean);
  return (
    sentences.length > 0 &&
    sentences.every((sentence) =>
      UPDATE_SENTENCES.some((allowed) => allowed.test(sentence)),
    )
  );
}
