import type { FilePlace } from "../db/repo-texts";

/**
 * How everybody else calls a text: GitHub's ID of the repo and the path in it,
 * such as `1234/docs/specs/backups.md`. It stays the same when the repo gets
 * another name.
 */
export const placeOf = ({ repoId, path }: FilePlace) => `${repoId}/${path}`;

/** Undefined for anything that can't be a Markdown file in this folder. */
export function readPlace(
  place: string,
  folder: string,
): FilePlace | undefined {
  const [, id = "", path = ""] = place.match(/^([1-9]\d{0,14})\/(.+)$/s) ?? [];
  const isInside =
    path.startsWith(`${folder}/`) &&
    /\.md$/i.test(path) &&
    path.split("/").every((part) => !/^\.{0,2}$/.test(part));
  return isInside ? { repoId: Number(id), path } : undefined;
}
