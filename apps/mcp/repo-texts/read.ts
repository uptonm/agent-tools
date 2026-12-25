import {
  type About,
  acceptCopy,
  type FilePlace,
  type Folder,
  listAbout,
  listFolders,
  readCopy,
  type Shelf,
} from "../db/repo-texts";
import { type Found, findIn, wordsIn } from "../texts/find";
import { openTexts } from "./opened";
import { placeOf, readPlace } from "./place";
import { titleOf } from "./title";

/** An agent gets nothing of a repo that's gone. The owner can still read its copy. */
export type Reader = "owner" | "agent";

/** Why the owner sees a mark: what's in the repo isn't what they last approved. */
export type Mark = "new" | "changed" | "deleted";

export interface Listed extends About, FilePlace {
  readonly title: string;
  /** What everybody else calls it. */
  readonly place: string;
  readonly repo: Folder;
  readonly mark: Mark | undefined;
}

function markOf({ blob, approvedBlob }: About): Mark | undefined {
  if (blob === null) return "deleted";
  if (approvedBlob === null) return "new";
  return blob === approvedBlob ? undefined : "changed";
}

/** Every repo that GitHub showed, also those without such a folder. */
export const listRepos = (shelf: Shelf): Promise<Folder[]> =>
  listFolders(shelf);

/**
 * An agent also gets one that was deleted, until the owner accepts that:
 * whoever can push can delete it, and what the owner approved still counts.
 */
const mayRead = (reader: Reader, repo: Folder, { blob, approvedBlob }: About) =>
  reader === "owner" ||
  (repo.goneSince === null && (blob !== null || approvedBlob !== null));

const toListed = (file: About & FilePlace, repo: Folder): Listed => ({
  ...file,
  title: titleOf(file),
  place: placeOf(file),
  repo,
  mark: markOf(file),
});

/** What has a mark is on top, and then the latest change. */
const byMarkAndTime = (one: Listed, other: Listed) =>
  Number(!one.mark) - Number(!other.mark) ||
  Number(other.changedAt) - Number(one.changedAt) ||
  one.title.localeCompare(other.title, "en");

/** All repos in one list. */
export async function list(shelf: Shelf, reader: Reader): Promise<Listed[]> {
  const [folders, files] = await Promise.all([
    listFolders(shelf),
    listAbout(shelf),
  ]);
  const repos = new Map(folders.map((folder) => [folder.repoId, folder]));
  return files
    .flatMap((file) => {
      const repo = repos.get(file.repoId);
      return repo && mayRead(reader, repo, file) ? [toListed(file, repo)] : [];
    })
    .toSorted(byMarkAndTime);
}

export interface Opened extends Listed {
  /** Undefined for one that was deleted, or that can't be shown here. */
  readonly text: string | undefined;
  /** What the owner last approved, if that's another text and can be shown. An agent gets it too, with the mark, because that's what it should build by. */
  readonly approved: string | undefined;
}

/** Undefined when there's none, or when this reader may not see it. */
export async function open(
  shelf: Shelf,
  reader: Reader,
  place: string,
): Promise<Opened | undefined> {
  const at = readPlace(place, shelf.folder);
  if (!at) return undefined;
  const [folders, { copy: file }] = await Promise.all([
    listFolders(shelf),
    readCopy(shelf, at),
  ]);
  const repo = folders.find(({ repoId }) => repoId === at.repoId);
  return file && repo && mayRead(reader, repo, file)
    ? { ...toListed(file, repo), text: file.text, approved: file.approved }
    : undefined;
}

export interface Hit {
  readonly file: Listed;
  /** In the order of the text. */
  readonly sections: readonly Found[];
}

/**
 * Every text that has all the words, and the sections that have them. It goes
 * through what the repos have, so it leaves out what was deleted there.
 */
export async function search(
  shelf: Shelf,
  reader: Reader,
  query: string,
): Promise<{ hits: Hit[]; total: number; deleted: Listed[] }> {
  const all = await list(shelf, reader);
  const files = all.filter(({ blob }) => blob !== null);
  const words = wordsIn(query);
  const texts = words.length > 0 ? await openTexts(shelf, files) : new Map();
  const hits = files.flatMap((file) => {
    // Not its folder or repo, because then a word in those would find everything there.
    const about = `${file.title}\n${file.path.split("/").at(-1)}`;
    const sections = findIn(texts.get(file) ?? "", words, about);
    return sections.length > 0 ? [{ file, sections }] : [];
  });
  const deleted = all.filter(({ blob }) => blob === null);
  return { hits, total: files.length, deleted };
}

/**
 * Takes the mark away, by what the owner saw: the ID of the file's content, or
 * null when it was deleted. False when that isn't how it is any more.
 */
export async function accept(
  shelf: Shelf,
  place: string,
  blob: string | null,
): Promise<boolean> {
  const at = readPlace(place, shelf.folder);
  return at ? acceptCopy(shelf, at, blob) : false;
}
