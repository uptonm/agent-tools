import type { About, Copy, Sealed } from "../db/repo-texts";

/** A file as GitHub lists it: where it is, and the ID of what's in it. */
export interface FileNow {
  readonly path: string;
  readonly blob: string;
}

/** What had to be read about a file that isn't as it was. */
export interface Fresh {
  /** Who changed it last, in which commit and when. Or who deleted it. */
  readonly last: Pick<About, "by" | "changedIn" | "changedAt">;
  /** Left out for a file that's gone. */
  readonly content?: Pick<Copy, "text" | "heading">;
}

/**
 * What isn't as the copy has it. A file that moved is one that's gone and one
 * that's new: whoever moves it picks its path, and the owner approved the text
 * under the old one.
 */
export function differences<Copied extends Pick<Copy, "path" | "blob">>(
  copies: readonly Copied[],
  files: readonly FileNow[],
) {
  const byPath = new Map(copies.map((copy) => [copy.path, copy]));
  const paths = new Set(files.map(({ path }) => path));
  const added: FileNow[] = [];
  const changed: { copy: Copied; file: FileNow }[] = [];
  for (const file of files) {
    const copy = byPath.get(file.path);
    if (!copy) added.push(file);
    else if (copy.blob !== file.blob) changed.push({ copy, file });
  }
  // Not those that were gone already.
  const deleted = copies.filter(
    ({ path, blob }) => blob !== null && !paths.has(path),
  );
  return { added, changed, deleted };
}

/** What the owner approved stays with the text for as long as the file has another one. */
export function approvedNextTo(copy: Copy, blob: string | null): Sealed | null {
  if (copy.approvedBlob === null || copy.approvedBlob === blob) return null;
  return copy.approvedBlob === copy.blob ? copy.text : copy.approved;
}

/**
 * The copy of one repo, brought up to date. Only `accept` and a yes change what
 * the owner approved, so nothing is when a repo is read for the first time.
 * What was there then is noted, because they can accept that all at once.
 */
export function merge(
  copies: readonly Copy[],
  files: readonly FileNow[],
  {
    isFirst,
    freshOf,
  }: {
    readonly isFirst: boolean;
    readonly freshOf: (path: string) => Fresh;
  },
): Copy[] {
  const { added, changed, deleted } = differences(copies, files);
  const contentAt = (path: string) => {
    const { content } = freshOf(path);
    if (!content) throw new Error("A file that changed wasn't read.");
    return content;
  };
  const after = new Map(copies.map((copy) => [copy.path, copy]));
  for (const { copy, file } of changed) {
    after.set(file.path, {
      ...copy,
      ...freshOf(file.path).last,
      ...contentAt(file.path),
      blob: file.blob,
      approved: approvedNextTo(copy, file.blob),
    });
  }
  for (const copy of deleted) {
    // Nobody misses one that the owner never approved.
    if (copy.approvedBlob === null) after.delete(copy.path);
    else {
      after.set(copy.path, {
        ...copy,
        ...freshOf(copy.path).last,
        ...{ blob: null, text: null, heading: null },
        approved: approvedNextTo(copy, null),
      });
    }
  }
  for (const file of added) {
    after.set(file.path, {
      ...{ ...freshOf(file.path).last, ...contentAt(file.path), ...file },
      ...{ approvedBlob: null, approvedHeading: null, approved: null },
      firstBlob: isFirst ? file.blob : null,
    });
  }
  return [...after.values()];
}
