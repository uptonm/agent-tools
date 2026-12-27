import type { Difference } from "../../../texts/compare";
import { hasHidden } from "../../../texts/hidden";
import { lookAlikesIn } from "../../../texts/look-alikes";
import { isTooLong } from "../../../texts/paragraphs";

// Keep the marked-up review for unusual characters that raw syntax
// highlighting could hide, or if the complete comparison is unavailable.
export function canShowLines({ before, after, missing }: Difference) {
  return (
    !missing &&
    before !== after &&
    [before, after].every(
      (text) =>
        !isTooLong(text) &&
        !hasHidden(text) &&
        !lookAlikesIn(text, true).length &&
        !/[\t\p{Zs}]{20,}/u.test(text),
    )
  );
}
