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
  /** Left out for a file that's gone, and for one that only moved. */
  readonly content?: Pick<Copy, "text" | "heading">;
}

type Known = Pick<Copy, "path" | "blob" | "approvedBlob">;

/** What's in a file, also after it was deleted: then it's what the owner approved. */
const contentOf = ({ blob, approvedBlob }: Known) => blob ?? approvedBlob;

/**
 * What isn't as the copy has it. A file that's gone and one that's new with
 * the same content are one that moved.
 */
export function differences<Copied extends Known>(
  copies: readonly Copied[],
  files: readonly FileNow[],
) {
  const byPath = new Map(copies.map((copy) => [copy.path, copy]));
  const paths = new Set(files.map(({ path }) => path));
  const missing = copies.filter(({ path }) => !paths.has(path));
  const added: FileNow[] = [];
  const changed: { copy: Copied; file: FileNow }[] = [];
  const moved: { copy: Copied; file: FileNow }[] = [];
  for (const file of files) {
    const copy = byPath.get(file.path);
    if (copy) {
      if (copy.blob !== file.blob) changed.push({ copy, file });
      continue;
    }
    const from = missing.findIndex((each) => contentOf(each) === file.blob);
    const [old] = from < 0 ? [] : missing.splice(from, 1);
    if (old) moved.push({ copy: old, file });
    else added.push(file);
  }
  return {
    ...{ added, changed, moved },
    /** Those that were gone already aren't in it. */
    deleted: missing.filter(({ blob }) => blob !== null),
  };
}

/** What the owner approved stays with the text for as long as the file has another one. */
function approvedNextTo(copy: Copy, blob: string | null): Sealed | null {
  if (copy.approvedBlob === null || copy.approvedBlob === blob) return null;
  return copy.approvedBlob === copy.blob ? copy.text : copy.approved;
}

/**
 * The copy of one repo, brought up to date. Only `accept` and a yes change what
 * the owner approved. The first time, that's everything there is: otherwise
 * each file would start with a mark.
 */
export function merge(
  copies: readonly Copy[],
  files: readonly FileNow[],
  freshOf: (path: string) => Fresh,
  isFirst: boolean,
): Copy[] {
  const { added, changed, moved, deleted } = differences(copies, files);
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
        ...{ blob: null, text: null },
        approved: approvedNextTo(copy, null),
      });
    }
  }
  for (const { copy, file } of moved) {
    after.delete(copy.path);
    after.set(file.path, {
      ...copy,
      ...freshOf(file.path).last,
      ...file,
      // One that was gone for a while has its text only as what was approved.
      ...(copy.blob === null && { text: copy.approved, approved: null }),
    });
  }
  for (const file of added) {
    after.set(file.path, {
      ...freshOf(file.path).last,
      ...contentAt(file.path),
      ...file,
      approvedBlob: isFirst ? file.blob : null,
      approved: null,
    });
  }
  return [...after.values()];
}

/** What the site saved in the repo, after the owner said yes. */
export interface OwnChange {
  readonly path: string;
  /** The ID of what was in the file before. Null when there was none. */
  readonly from: string | null;
  readonly blob: string;
  readonly text: Sealed;
  readonly heading: string | null;
  readonly last: Fresh["last"];
}

/**
 * The copy of that file after it. The owner approved the whole text when they
 * had approved what was there before, or when there was none. Otherwise they
 * saw a part of it, and the mark stays. With `isNext`, the copy is from right
 * before this. Otherwise a look has seen this already, and maybe more, so its
 * text stays. Undefined when that look knows best.
 */
export function mergeOwn(
  copy: Copy | undefined,
  { path, from, blob, text, heading, last }: OwnChange,
  isNext: boolean,
): Copy | undefined {
  const isApproved =
    from === null || copy?.approvedBlob === from || copy?.approvedBlob === blob;
  if (!isNext) {
    if (!copy || !isApproved) return undefined;
    const approved = copy.blob === blob ? null : text;
    return { ...copy, approvedBlob: blob, approved };
  }
  const now = { ...last, path, blob, text, heading };
  return !copy || isApproved
    ? { ...now, approvedBlob: blob, approved: null }
    : { ...copy, ...now, approved: approvedNextTo(copy, blob) };
}
