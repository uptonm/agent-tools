import { SPECS } from "../../../db/repo-texts";
import { findSpecPull } from "../../../db/spec-pulls";
import type { LookedUp, Unreadable } from "../../../decisions/look";
import { differenceOf } from "../../../suggestions/change";
import type { SuggestionDetails } from "../../../suggestions/suggestions";
import { isTooLong } from "../../../texts/paragraphs";
export function specOf(decision: LookedUp | Unreadable) {
  if (decision.isUnreadable) return undefined;
  const shown = decision.shown;
  return shown && "place" in shown && typeof shown.place === "string"
    ? shown.place
    : undefined;
}

export async function linkedChoices(userId: string, decision: LookedUp) {
  const { shown, can, about, seen, id } = decision;
  const place = specOf(decision);
  if (
    decision.kind !== SPECS.kind ||
    decision.status !== "waiting" ||
    !shown ||
    !place ||
    !seen ||
    (shown.choices ? !can.choose : !can.yes)
  )
    return [];
  const details = shown.details as SuggestionDetails | undefined;
  if (!details?.suggestions.length) return [];
  const choices = await Promise.all(
    details.suggestions.map(async ({ id: choice, after }) => {
      const diff = differenceOf(details.before, after);
      if (diff.missing || isTooLong(diff.before) || isTooLong(diff.after))
        return;
      const pull = await findSpecPull(userId, choice);
      if (
        pull?.status !== "waiting" ||
        pull.requestId !== about ||
        `${pull.repoId}/${pull.path}` !== place
      )
        return;
      return {
        id,
        seen,
        choice,
        multiple: Boolean(shown.choices),
        url: pull.url,
        headSha: pull.headSha,
      };
    }),
  );
  return choices.filter((choice) => choice !== undefined);
}
export async function reviewInSpecs(userId: string, decision: LookedUp) {
  const linked = await linkedChoices(userId, decision);
  return (
    linked.length > 0 &&
    linked.length ===
      (decision.shown?.details as SuggestionDetails | undefined)?.suggestions
        .length
  );
}
