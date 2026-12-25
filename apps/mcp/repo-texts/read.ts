import {
  type About,
  acceptCopy,
  acceptFirstOnes,
  type FilePlace,
  type Folder,
  listAbout,
  listFirstOnes,
  listFolders,
  readCopy,
  type Shelf,
} from "../db/repo-texts";
import { type Found, findIn, wordsIn } from "../texts/find";
import { openTexts } from "./opened";
import { placeOf, readPlace } from "./place";
import { titleOf } from "./title";

/**
 * The owner sees what the repos have, and what of it they haven't approved. An
 * agent gets only what they approved: whoever can push can write anything into
 * a repo, and other agents would build by it. So for an agent, no field of what
 * these functions return has a word that the owner hasn't said yes to.
 */
export type Reader = "owner" | "agent";

/** Why the owner sees a mark: what's in the repo isn't what they last approved. */
export type Mark = "new" | "changed" | "deleted";

/** For an agent, `blob` and `heading` are of what the owner approved, and nobody is named. */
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

/** Every repo that GitHub showed, also those without such a folder. Why one couldn't be read can name a file in it, so an agent only gets that it couldn't. */
export async function listRepos(
  shelf: Shelf,
  reader: Reader,
): Promise<Folder[]> {
  const repos = await listFolders(shelf);
  if (reader === "owner") return repos;
  const problem = "Not all of it could be read.";
  return repos.map((repo) =>
    repo.problem === null ? repo : { ...repo, problem },
  );
}

/**
 * What this reader gets of a file, if anything. An agent still gets one that
 * was changed or deleted, as the owner approved it, until they accept that. Of
 * a repo that's gone, an agent gets nothing, and the owner what they approved a
 * version of. The rest leaves at once: they took the repo away from the App.
 */
function seenBy(
  reader: Reader,
  file: About & FilePlace,
  repo: Folder,
): Listed | undefined {
  const listed = {
    ...file,
    ...{ title: titleOf(file), place: placeOf(file) },
    ...{ repo, mark: markOf(file) },
  };
  const { approvedBlob, approvedHeading } = file;
  const isGone = repo.goneSince !== null;
  if (approvedBlob === null && (isGone || reader === "agent")) return undefined;
  if (reader === "owner") return listed;
  if (isGone) return undefined;
  return {
    ...{ ...listed, blob: approvedBlob, heading: approvedHeading },
    ...{ by: null, changedIn: null },
  };
}

/** Nothing in a repo that's gone waits for the owner any more. */
const waits = ({ mark, repo }: Listed) =>
  mark !== undefined && repo.goneSince === null;

/** What waits for the owner is on top, and then the latest change. */
const byWaitingAndTime = (one: Listed, other: Listed) =>
  Number(waits(other)) - Number(waits(one)) ||
  Number(other.changedAt) - Number(one.changedAt) ||
  one.title.localeCompare(other.title, "en");

/** All repos in one list. */
export async function list(shelf: Shelf, reader: Reader): Promise<Listed[]> {
  const [folders, files] = await Promise.all([
    listRepos(shelf, reader),
    listAbout(shelf),
  ]);
  const repos = new Map(folders.map((folder) => [folder.repoId, folder]));
  return files
    .flatMap((file) => {
      const repo = repos.get(file.repoId);
      return (repo && seenBy(reader, file, repo)) ?? [];
    })
    .toSorted(byWaitingAndTime);
}

export interface Opened extends Listed {
  /** Undefined for one that was deleted, or that can't be shown here. For an agent, it's always what the owner last approved. */
  readonly text: string | undefined;
  /** Only for the owner: what they last approved, if that's another text and can be shown. */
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
    listRepos(shelf, reader),
    readCopy(shelf, at),
  ]);
  const repo = folders.find(({ repoId }) => repoId === at.repoId);
  const listed = file && repo && seenBy(reader, file, repo);
  if (!listed) return undefined;
  const { text, approved, blob, approvedBlob } = file;
  if (reader === "owner") return { ...listed, text, approved };
  const own = blob === approvedBlob ? text : approved;
  return { ...listed, text: own, approved: undefined };
}

export interface Hit {
  readonly file: Listed;
  /** In the order of the text. */
  readonly sections: readonly Found[];
}

/**
 * Every text that has all the words, and the sections that have them. For the
 * owner, it goes through what the repos have, so without what was deleted there.
 */
export async function search(
  shelf: Shelf,
  reader: Reader,
  query: string,
): Promise<{ hits: Hit[]; total: number }> {
  const all = await list(shelf, reader);
  const files = all.filter(({ blob }) => blob !== null);
  const words = wordsIn(query);
  const version = reader === "owner" ? "repo" : "approved";
  const texts =
    words.length > 0 ? await openTexts(shelf, files, version) : new Map();
  const hits = files.flatMap((file) => {
    // Not its folder or repo, because then a word in those would find everything there.
    const about = `${file.title}\n${file.path.split("/").at(-1)}`;
    const sections = findIn(texts.get(file) ?? "", words, about);
    return sections.length > 0 ? [{ file, sections }] : [];
  });
  return { hits, total: files.length };
}

/** What the owner saw of one spec: where it is, and the ID of what's in it. */
export interface Seen {
  readonly place: string;
  readonly blob: string;
}

/** What the owner can accept all at once in one repo. */
export interface FirstOnes {
  readonly seen: readonly Seen[];
  /** How many more came with them that can't be shown, so they can't be accepted. */
  readonly unreadable: number;
}

/**
 * By repo: what was there when it was read for the first time, still is like
 * that, and isn't accepted yet. What comes or changes later needs a look of
 * its own, so nothing slips through between the others.
 */
export async function listFirst(shelf: Shelf): Promise<Map<number, FirstOnes>> {
  const byRepo = Map.groupBy(
    await listFirstOnes(shelf),
    ({ repoId }) => repoId,
  );
  return new Map(
    [...byRepo].map(([repoId, ones]) => {
      const readable = ones.filter(({ isReadable }) => isReadable);
      const seen = readable.map((one) => ({
        ...{ place: placeOf(one), blob: one.blob },
      }));
      return [repoId, { seen, unreadable: ones.length - seen.length }];
    }),
  );
}

/** Accepts those that are still as the owner saw them, and returns how many that were. */
export function acceptFirst(
  shelf: Shelf,
  seen: readonly Seen[],
): Promise<number> {
  const ones = seen.flatMap(({ place, blob }) => {
    const at = readPlace(place, shelf.folder);
    return at ? [{ ...at, blob }] : [];
  });
  return acceptFirstOnes(shelf, ones);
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
