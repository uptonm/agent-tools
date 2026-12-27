import { SPECS } from "../../../db/repo-texts";
import { listWaiting, UNREADABLE } from "../../../decisions/look";
import { type Listed, list } from "../../../repo-texts/read";
import { specsOf } from "../../../repo-texts/specs";
import { attempt } from "../../../server/attempt";
import { reviewOfSpec } from "./address";

export const specSuggestions = async (userId: string) =>
  (await listWaiting(userId, { kind: SPECS.kind })).filter(
    ({ status }) => status === "waiting",
  );

export const byReviewTime = (
  one: { at: Date | null },
  other: { at: Date | null },
) => Number(other.at) - Number(one.at);

export async function reviewQueue(userId: string, specs: readonly Listed[]) {
  const suggestions = await specSuggestions(userId);
  return [
    ...specs
      .filter(({ mark, repo }) => mark && !repo.goneSince)
      .map((spec) => ({
        id: spec.place,
        at: spec.changedAt,
        href: reviewOfSpec(spec),
        title: spec.title,
      })),
    ...suggestions.map((each) => ({
      id: each.id,
      at: each.createdAt,
      href: `/approvals/${each.id}`,
      title: each.isUnreadable ? UNREADABLE : each.title,
    })),
  ].sort(byReviewTime);
}

export function afterReview<Review extends { id: string }>(
  waiting: readonly Review[],
  id: string,
): Review | undefined {
  return waiting.find((each) => each.id !== id);
}

export async function nextSpecReview(userId: string, id: string) {
  let href: string | undefined;
  await attempt(async () => {
    const all = await list(specsOf(userId), "owner");
    href = afterReview(await reviewQueue(userId, all), id)?.href;
  }, "Finding the next spec review");
  return href ?? "/specs";
}
