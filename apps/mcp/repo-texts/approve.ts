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
    return { ...copy, approvedBlob, approved: null };
  }
  // It was done before, and the change would be in there twice.
  if (before !== undefined && isIn(before)) return copy;
  const approved = sealText(shelf, repoId, approvedBlob, after);
  return { ...copy, approvedBlob, approved };
}

const NOT_THERE: Omit<Copy, "path"> = {
  ...{ blob: null, text: null, approvedBlob: null, approved: null },
  ...{ heading: null, by: null, changedIn: null, changedAt: null },
};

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
  changeApproved(shelf, at, (copy) => {
    if (copy) return withApproved(shelf, at.repoId, copy, change);
    const missing = { ...NOT_THERE, path: at.path };
    const text = change.addTo(undefined);
    const heading = text === undefined ? null : headingOf(text);
    return withApproved(shelf, at.repoId, { ...missing, heading }, change);
  });
