import { blobIdOf } from "@agent-tools/github";
import {
  type Copy,
  changeApproved,
  type FilePlace,
  openApproved,
  type Shelf,
  sealText,
} from "../db/repo-texts";
import type { Approved } from "../suggestions/home";
import { headingOf } from "./title";

/**
 * The copy of a file once a change that the owner said yes to is in the repo.
 * What they have approved is what it was before plus this change. So there's
 * no mark when exactly that is in the file. With anything more in it, the mark
 * stays, and shows only the rest.
 *
 * It's the same whether the copy has the new text already or gets it later, and
 * also when this is done twice.
 */
export function withApproved(
  shelf: Shelf,
  repoId: number,
  copy: Copy,
  { isIn, addTo }: Approved,
): Copy {
  const before = openApproved(shelf, repoId, copy);
  const after = addTo(before);
  if (after === undefined) return copy;
  const approvedBlob = blobIdOf(after);
  if (approvedBlob === copy.approvedBlob) return copy;
  if (approvedBlob === copy.blob) {
    const { heading } = copy;
    return { ...copy, approvedBlob, approvedHeading: heading, approved: null };
  }
  // It was done before, and the change would be in there twice.
  if (before !== undefined && isIn(before)) return copy;
  return {
    ...{ ...copy, approvedBlob, approvedHeading: headingOf(after) },
    approved: sealText(shelf, repoId, approvedBlob, after),
  };
}

const NOT_THERE: Omit<Copy, "path"> = {
  ...{ blob: null, text: null, approvedBlob: null, approved: null },
  ...{ heading: null, approvedHeading: null, firstBlob: null },
  ...{ by: null, changedIn: null, changedAt: null },
};

/** The owner wants no file there. While the repo still has one, it's like one that they never approved. */
export const noteNone = (shelf: Shelf, at: FilePlace): Promise<void> =>
  changeApproved(shelf, at, (copy = { ...NOT_THERE, path: at.path }) => ({
    ...copy,
    ...{ approvedBlob: null, approvedHeading: null, approved: null },
  }));

/**
 * For a change that got into the repo by a pull request, or whose answer got
 * lost. The copy may not have a new file yet. It's kept like one that was
 * deleted then, so the next look knows that the owner approved it. If somebody
 * has deleted it meanwhile, that's how it is.
 */
export const noteApproved = (
  shelf: Shelf,
  at: FilePlace,
  change: Approved,
): Promise<void> =>
  changeApproved(shelf, at, (copy = { ...NOT_THERE, path: at.path }) =>
    withApproved(shelf, at.repoId, copy, change),
  );
