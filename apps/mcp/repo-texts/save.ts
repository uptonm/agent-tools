import { setTimeout as sleep } from "node:timers/promises";
import {
  connect,
  github,
  isFree,
  proposeText,
  readHead,
  type SavedText,
  saveText,
  toProposeIn,
  toSaveIn,
} from "@agent-tools/github";
import { ToolError } from "@agent-tools/internal";
import { toolContext } from "../calls/tool-context";
import {
  branchFor,
  changeCopy,
  type FilePlace,
  type Folder,
  listFolders,
  readCopy,
  type Shelf,
  sealText,
} from "../db/repo-texts";
import { note } from "../server/note";
import type { Approved, Proposed } from "../suggestions/home";
import { withApproved } from "./approve";
import { approvedNextTo } from "./merge";
import { commitTitle, headingOf } from "./title";

/** Not there after so many tries, although nobody pushed. Mostly a rule of the repo is against it. */
const REFUSALS = 3;
const BETWEEN_TRIES_MS = 500;
/** Others can push at that very moment. */
const TRIES = 4;

/** A repo where something can be saved. */
export async function openRepo(shelf: Shelf, repoId: number): Promise<Folder> {
  const repo = (await listFolders(shelf)).find((one) => one.repoId === repoId);
  if (!repo || repo.goneSince) {
    throw new ToolError(
      "not_found",
      "There's no such repo, or the GitHub App can't see it any more.",
    );
  }
  if (repo.isArchived) {
    throw new ToolError(
      "not_allowed",
      `${repo.name} is archived, so nothing can be saved there.`,
    );
  }
  if (!repo.readAt) {
    throw new ToolError("upstream", `${repo.name} hasn't been read yet.`);
  }
  return repo;
}

/** One file in such a repo, as of the commit that the copy is from. */
export async function openFile(shelf: Shelf, at: FilePlace) {
  const [repo, { commit, copy }] = await Promise.all([
    openRepo(shelf, at.repoId),
    readCopy(shelf, at),
  ]);
  if (commit === null) {
    throw new ToolError(
      "not_allowed",
      `${repo.name} is empty, so nothing can be saved there. It needs a first commit.`,
    );
  }
  return { repo, commit, copy };
}

export interface NewText {
  /** The commit that it's made from. */
  readonly onto: string;
  /** Undefined takes the file away. */
  readonly text: string | undefined;
  /** Whether the copy has no file there. */
  readonly isNew: boolean;
  /** What the owner said yes to. */
  readonly change: Approved;
  /** Nothing in it may be an agent's words: a commit stays, and others read it. */
  readonly title: string;
  /** The same for the lines below it. */
  readonly lines: readonly string[];
  /** What it's saved for, in words of our own. The same when it's tried again, and another one for each new text. */
  readonly reason: string;
  /** Whether it's in a pull request already, so it doesn't go onto the main branch. */
  readonly isProposed?: boolean;
}

/** A yes is for one commit. Whatever somebody adds to that branch later, this stays true. */
const aboutPull = (commit: string) =>
  `The owner said yes to commit ${commit} in Agent Tools, and to nothing after it. It's here because GitHub took no commit on the main branch.`;

/**
 * One commit on the main branch of a repo, and the copy has it right after.
 * Only for what the owner said yes to.
 *
 * GitHub takes it only right after the commit that it's made from. So when
 * anybody has pushed anything since, nothing is saved, and this returns false.
 * A try can hang and arrive at any time, and it's no different then: also when
 * the file is back to what it was, the repo isn't back at that commit.
 *
 * After anything but a clear yes from GitHub, this looks where the main branch
 * is. If it has moved, that can be our own commit, and whoever called this
 * finds out. If it hasn't, three times in a row, it goes into a pull request
 * instead. Mostly a rule of the repo is against the commit, but nobody knows.
 */
export async function saveInRepo(
  shelf: Shelf,
  at: FilePlace,
  next: NewText,
): Promise<boolean | Proposed> {
  const { onto, text, isNew, title, lines, reason, isProposed = false } = next;
  const { repoId, path } = at;
  const repo = await openRepo(shelf, repoId);
  const context = toolContext(shelf.userId, github);
  const { client } = await connect(context, toSaveIn(repoId));
  const file = { path, text, title, more: lines.join("\n") };
  for (let refusals = 0; ; refusals++) {
    const head = await readHead(client, repo.name);
    if (head.commit !== onto) return false;
    // The copy only has files, and a commit would replace whatever else is there.
    if (isNew && refusals === 0 && !(await isFree(client, head, path))) {
      throw new ToolError(
        "not_allowed",
        `Something else is in its place in ${repo.name}, such as a link to another file. Nothing was saved.`,
      );
    }
    if (isProposed || refusals === REFUSALS) {
      // Only now, because the App may do the rest without being allowed to open one.
      const proposing = await connect(context, toProposeIn(repoId));
      const branch = branchFor(shelf, at, reason);
      const link = await proposeText(proposing.client, head, {
        ...{ ...file, branch, about: aboutPull },
      });
      return link === undefined ? false : { link };
    }
    const saved = await saveText(client, head, file);
    if (saved) {
      await noteOwn(shelf, at, next, saved);
      return true;
    }
    await sleep(BETWEEN_TRIES_MS);
  }
}

/** Into the copy. It's saved, whatever happens to that. */
const noteOwn = (
  shelf: Shelf,
  at: FilePlace,
  { onto, text, change }: NewText,
  { blob, commit, by, at: changedAt }: SavedText,
): Promise<void> =>
  note("the copy of a text in a repo", () =>
    changeCopy(shelf, at, { onto, commit }, (copy, isNext) => {
      if (text === undefined || blob === null) return isNext ? "none" : copy;
      // Otherwise a look has seen it already, and maybe more.
      const now = isNext
        ? {
            ...{ path: at.path, blob, by, changedAt, changedIn: commit },
            text: sealText(shelf, at.repoId, blob, text),
            heading: headingOf(text),
            approvedBlob: copy?.approvedBlob ?? null,
            approvedHeading: copy?.approvedHeading ?? null,
            approved: copy ? approvedNextTo(copy, blob) : null,
            firstBlob: copy?.firstBlob ?? null,
          }
        : copy;
      return now && withApproved(shelf, at.repoId, now, change);
    }),
  );

/**
 * Once the repo isn't at the commit any more that a text was made from. When it
 * can't be read again, the text can't be made again either, and this says why.
 */
export async function catchUp(
  shelf: Shelf,
  repoId: number,
  onto: string,
  refresh: () => Promise<void>,
): Promise<void> {
  await refresh();
  const { commit, problem } = await openRepo(shelf, repoId);
  if (commit === onto && problem) throw new ToolError("upstream", problem);
}

/** They have approved all of it before. */
const PUT_BACK: Approved = { isIn: () => true, addTo: (text) => text };

/** "already" when it was what the owner approved before anybody did anything, such as after they accepted it on another page. */
export type PutBack = boolean | "already" | Proposed;

/**
 * Makes a file what the owner last approved, by what they saw: the ID of
 * what's in it, or null when it was deleted. False when that isn't how it is
 * any more. `refresh` brings the copy of its repo up to date.
 */
export async function putBack(
  shelf: Shelf,
  at: FilePlace,
  blob: string | null,
  refresh: () => Promise<void>,
): Promise<PutBack> {
  for (let left = TRIES; left > 0; left--) {
    const { commit, copy } = await openFile(shelf, at);
    if (copy?.blob && copy.blob === copy.approvedBlob) {
      // Later, it can be what this one did itself a moment ago.
      return left === TRIES ? "already" : true;
    }
    if (!copy?.approvedBlob || copy.blob !== blob) return false;
    if (copy.approved === undefined) {
      throw new ToolError(
        "invalid_input",
        "What you approved is too long to be put back here. Do it in the repo.",
      );
    }
    const isBack = await saveInRepo(shelf, at, {
      ...{ onto: commit, text: copy.approved, change: PUT_BACK },
      isNew: copy.blob === null,
      title: commitTitle("Put back", copy.approvedHeading, "text"),
      lines: [],
      // The same for a second press, and another one after the next change.
      reason: `put back ${copy.changedIn ?? copy.approvedBlob}`,
    });
    if (isBack !== false) return isBack;
    await catchUp(shelf, at.repoId, commit, refresh);
  }
  throw new ToolError("upstream", "Others are pushing to this repo right now.");
}
