import type { Mark } from "../../../repo-texts/read";

/** Why a spec has a mark, for the list and on top of its page. */
export const MARKS: Record<Mark, string> = {
  new: "New in the repo",
  changed: "Changed in the repo",
  deleted: "Deleted in the repo",
};
