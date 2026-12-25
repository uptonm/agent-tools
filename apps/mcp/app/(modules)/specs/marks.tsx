import { Badge } from "@agent-tools/design-kit";
import type { Listed, Mark } from "../../../repo-texts/read";

const MARKS: Record<Mark, string> = {
  new: "New in the repo",
  changed: "Changed in the repo",
  deleted: "Deleted in the repo",
};

/** Why a spec has a mark, the same in the list and in a search. Nothing in a repo that's gone waits for the owner any more. */
export function badgeOf({ repo, mark }: Listed) {
  if (repo.goneSince !== null) return <Badge>Repo is gone</Badge>;
  return mark && <Badge tone="warning">{MARKS[mark]}</Badge>;
}
