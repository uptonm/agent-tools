import { randomUUID } from "node:crypto";
import {
  and,
  count,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  not,
  notExists,
  notInArray,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { SaveDelegation } from "./approval-answers";
import { db } from "./client";
import { isOn } from "./repos-on";
import { connectionPicks } from "./schema/connections";
import {
  keptApprovals,
  repoFolders,
  repoLooks,
  repoTexts,
} from "./schema/repo-texts";
import { digestOf, openValues, sealValues } from "./sealed-values";

/** Every Markdown file in this folder of a repo is a spec. `kind` is what `suggestions` call them. */
export const SPECS = { kind: "specs", folder: "docs/specs" } as const;

/** How long there's still a copy of a repo that's gone, or off. */
export const DAYS_GONE = 30;
/** For `blob`, when only the ID of what the owner approved was kept. It's no file's, so a look has to read this one. */
export const NOT_READ = "";
/** Whatever changes a whole repo sends this many rows at a time. */
const ROWS_AT_ONCE = 500;

type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

const now = sql`now()`;
/** So the next look at all repos doesn't wait. */
const LONG_AGO = new Date(0);

/** Which copy: one folder, such as `docs/specs`, in all repos of one user. */
export interface Shelf {
  readonly userId: string;
  readonly folder: string;
}

/** The right to change a copy, until somebody else takes it. */
export interface Turn extends Shelf {
  readonly turn: string;
}

/** A text as the database has it. Only this file opens it. */
export type Sealed = string & { readonly sealed: true };

/** What GitHub says about a repo. */
export interface RepoNow {
  readonly id: number;
  readonly name: string;
  readonly branch: string;
  readonly pushedAt: Date | null;
  readonly isArchived: boolean;
}

export type Folder = Omit<typeof repoFolders.$inferSelect, "userId" | "folder">;

/** What the list says about a file. */
export interface About {
  readonly path: string;
  /** Null for one that was deleted in the repo. */
  readonly blob: string | null;
  /** Null for one that the owner never approved. */
  readonly approvedBlob: string | null;
  /** What was in it when its repo was read for the first time. Null for one that came later. */
  readonly firstBlob: string | null;
  /** The one on top of its text. */
  readonly heading: string | null;
  /** The one on top of what the owner last approved. */
  readonly approvedHeading: string | null;
  /** Who changed it last. */
  readonly by: string | null;
  readonly changedIn: string | null;
  readonly changedAt: Date | null;
}

/** One file with its texts. */
export interface Copy extends About {
  /** Null when there's none, or when it can't be shown. */
  readonly text: Sealed | null;
  /** What the owner last approved, while that's another text. */
  readonly approved: Sealed | null;
}

/** Where a file is. */
export interface FilePlace {
  readonly repoId: number;
  readonly path: string;
}

type Row = typeof repoTexts.$inferSelect;

const onShelf = (
  table:
    | typeof repoLooks
    | typeof repoFolders
    | typeof repoTexts
    | typeof keptApprovals,
  { userId, folder }: Shelf,
) => and(eq(table.userId, userId), eq(table.folder, folder));

/** The files that anybody gets to see: those of the repos that are on. */
const shownTexts = (shelf: Shelf) =>
  and(onShelf(repoTexts, shelf), isOn(repoTexts));

const shownRepos = (shelf: Shelf) =>
  and(onShelf(repoFolders, shelf), isOn(repoFolders));

const inRepo = (shelf: Shelf, repoId: number) =>
  and(onShelf(repoTexts, shelf), eq(repoTexts.repoId, repoId));

const isFolder = (shelf: Shelf, repoId: number) =>
  and(onShelf(repoFolders, shelf), eq(repoFolders.repoId, repoId));

const isKeptIn = (shelf: Shelf, repoId: number) =>
  and(onShelf(keptApprovals, shelf), eq(keptApprovals.repoId, repoId));

/** By what's in it, because a row has two of them. */
const textLabel = (userId: string, repoId: number, blob: string) =>
  `${userId}/repo-text/${repoId}/${blob}`;

const aboutLabel = (
  { userId, folder }: Shelf,
  { repoId, path }: FilePlace,
): string => `${userId}/repo-text-about/${folder}/${repoId}/${path}`;

export const sealText = (
  { userId }: Shelf,
  repoId: number,
  blob: string,
  text: string,
) => sealValues(textLabel(userId, repoId, blob), { text }) as Sealed;

const openText = (
  { userId }: Shelf,
  repoId: number,
  blob: string | null,
  sealed: string | null,
): string | undefined =>
  blob === null || sealed === null
    ? undefined
    : openValues(textLabel(userId, repoId, blob), sealed).text;

/** What the owner approved last. Undefined when that's nothing, or can't be shown. */
export const openApproved = (
  shelf: Shelf,
  repoId: number,
  { blob, approvedBlob, text, approved }: Copy,
): string | undefined =>
  openText(
    shelf,
    repoId,
    approvedBlob,
    blob === approvedBlob ? text : approved,
  );

const aboutColumns = {
  userId: repoTexts.userId,
  folder: repoTexts.folder,
  repoId: repoTexts.repoId,
  path: repoTexts.path,
  blob: repoTexts.blob,
  approvedBlob: repoTexts.approvedBlob,
  firstBlob: repoTexts.firstBlob,
  encryptedAbout: repoTexts.encryptedAbout,
  changedIn: repoTexts.changedIn,
  changedAt: repoTexts.changedAt,
};

function toAbout(row: Pick<Row, keyof typeof aboutColumns>): About {
  const { path, blob, approvedBlob, firstBlob, changedIn, changedAt } = row;
  const about = openValues(aboutLabel(row, row), row.encryptedAbout);
  const heading = about.heading ?? null;
  return {
    ...{ path, blob, approvedBlob, firstBlob, changedIn, changedAt, heading },
    approvedHeading:
      blob === approvedBlob ? heading : (about.approvedHeading ?? null),
    by: about.by ?? null,
  };
}

const toCopy = (row: Row): Copy => ({
  ...toAbout(row),
  text: row.encryptedText as Sealed | null,
  approved: row.encryptedApproved as Sealed | null,
});

const toRow = (shelf: Shelf, repoId: number, copy: Copy): Row => {
  const { path, blob, approvedBlob, firstBlob, changedIn, changedAt } = copy;
  const { heading, approvedHeading, by } = copy;
  return {
    ...{ userId: shelf.userId, folder: shelf.folder, repoId, path },
    ...{ blob, approvedBlob, firstBlob, changedIn, changedAt },
    encryptedText: copy.text,
    encryptedApproved: copy.approved,
    encryptedAbout: sealValues(aboutLabel(shelf, { repoId, path }), {
      ...(heading !== null && { heading }),
      ...(approvedHeading !== null &&
        blob !== approvedBlob && { approvedHeading }),
      ...(by !== null && { by }),
    }),
  };
};

/**
 * In a commit, it proves that the site saved this suggestion there: an agent
 * can write commits too, and knows the ID of its suggestion.
 */
export const proofOf = (
  { userId }: Shelf,
  { repoId, path }: FilePlace,
  suggestionId: string,
): string =>
  digestOf("saved in a repo", userId, `${repoId}`, path, suggestionId);

/**
 * The branch for one text that waits in a pull request, by what it's saved
 * for. The same each time, and nobody can work it out: whoever can write in
 * the repo could open a pull request from it first, and the owner would be
 * sent to that one after their yes.
 */
export const branchFor = (
  { userId }: Shelf,
  { repoId, path }: FilePlace,
  reason: string,
): string =>
  `agent-tools/${digestOf("a branch in a repo", userId, `${repoId}`, path, reason)}`;

/**
 * Takes the right to change the copy from whoever has it. With `afterSeconds`,
 * only if nobody looked for that long, and undefined when somebody did. With
 * `isPartial`, it's for one repo, and the others are still to be looked at.
 */
export async function takeTurn(
  { userId, folder }: Shelf,
  { afterSeconds = 0, isPartial = false } = {},
): Promise<Turn | undefined> {
  const turn = randomUUID();
  const lookedAt = isPartial ? LONG_AGO : now;
  const taken = await db()
    .insert(repoLooks)
    .values({ userId, folder, turn, lookedAt })
    .onConflictDoUpdate({
      target: [repoLooks.userId, repoLooks.folder],
      set: { turn, lookedAt },
      setWhere: sql`${repoLooks.lookedAt} <= now() - make_interval(secs => ${afterSeconds})`,
    })
    .returning({ turn: repoLooks.turn });
  return taken.length > 0 ? { userId, folder, turn } : undefined;
}

/** As if nobody had looked, so the next one doesn't have to wait. */
export async function giveTurnBack(turn: Turn): Promise<void> {
  await db()
    .delete(repoLooks)
    .where(and(onShelf(repoLooks, turn), eq(repoLooks.turn, turn.turn)));
}

/** Changes the copy, or nothing and returns undefined when the turn is somebody else's by now. */
const inTurn = <Result>(
  turn: Turn,
  run: (transaction: Transaction) => Promise<Result>,
): Promise<Result | undefined> =>
  db().transaction(async (transaction) => {
    // Until the end, nobody else can take it.
    const [own] = await transaction
      .select({ turn: repoLooks.turn })
      .from(repoLooks)
      .where(and(onShelf(repoLooks, turn), eq(repoLooks.turn, turn.turn)))
      .for("update");
    return own ? run(transaction) : undefined;
  });

/** Of one user's repos that are on, all that were there so far. Those that are gone too. */
export async function listFolders(shelf: Shelf): Promise<Folder[]> {
  const rows = await db().select().from(repoFolders).where(shownRepos(shelf));
  return rows.map(({ userId, folder, ...rest }) => rest);
}

/** The repos where nothing can be saved, by the last look: GitHub doesn't list them any more, they're archived, or they're off. */
export async function listClosed(shelf: Shelf): Promise<Set<number>> {
  const { repoId, goneSince, isArchived } = repoFolders;
  const rows = await db()
    .select({ repoId })
    .from(repoFolders)
    .where(
      and(
        onShelf(repoFolders, shelf),
        or(isNotNull(goneSince), isArchived, not(isOn(repoFolders))),
      ),
    );
  return new Set(rows.map((row) => row.repoId));
}

/**
 * Saves GitHub's whole list of the repos that are on. Says how each one was
 * before, and which ones are gone: switched off, or not on GitHub's list.
 * Another main branch is only noted once it's read, because that's how the next
 * look knows that there's something to read.
 */
export const noteRepos = (turn: Turn, repos: readonly RepoNow[]) =>
  inTurn(turn, async (transaction) => {
    const { userId, folder } = turn;
    const rows = await transaction
      .select()
      .from(repoFolders)
      .where(onShelf(repoFolders, turn));
    const before = new Map(rows.map((row) => [row.repoId, row]));
    const changed = repos.filter((repo) => {
      const row = before.get(repo.id);
      return (
        !row ||
        row.goneSince !== null ||
        row.name !== repo.name ||
        row.isArchived !== repo.isArchived
      );
    });
    if (changed.length > 0) {
      await transaction
        .insert(repoFolders)
        .values(
          changed.map(({ id, name, branch, isArchived, pushedAt }) => ({
            ...{ userId, folder, repoId: id, name, branch, isArchived },
            // There's nothing to read before the first push.
            readAt: pushedAt === null ? now : null,
          })),
        )
        .onConflictDoUpdate({
          target: [repoFolders.userId, repoFolders.folder, repoFolders.repoId],
          set: {
            name: sql`excluded.name`,
            isArchived: sql`excluded.is_archived`,
            goneSince: null,
          },
        });
    }
    const there = new Set(repos.map(({ id }) => id));
    await transaction
      .update(repoFolders)
      .set({ goneSince: now })
      .where(
        and(
          onShelf(repoFolders, turn),
          isNull(repoFolders.goneSince),
          notInArray(repoFolders.repoId, [...there]),
        ),
      );
    const gone = [...before.keys()].filter((id) => !there.has(id));
    return { before, gone };
  });

/** What was kept of an older copy of this repo, for those files that this one doesn't have. */
async function listKept(
  from: Pick<Transaction, "select">,
  shelf: Shelf,
  repoId: number,
  copies: readonly Pick<About, "path">[],
): Promise<Copy[]> {
  const { path, blob } = keptApprovals;
  const rows = await from
    .select({ path, approvedBlob: blob })
    .from(keptApprovals)
    .where(isKeptIn(shelf, repoId));
  const known = new Set(copies.map((copy) => copy.path));
  return rows
    .filter((row) => !known.has(row.path))
    .map((row) => ({
      ...{ ...row, blob: NOT_READ, firstBlob: null, text: null },
      ...{ approved: null, heading: null, approvedHeading: null },
      ...{ by: null, changedIn: null, changedAt: null },
    }));
}

async function saveCopies(
  transaction: Transaction,
  shelf: Shelf,
  repoId: number,
  copies: readonly Copy[],
): Promise<void> {
  for (let from = 0; from < copies.length; from += ROWS_AT_ONCE) {
    await transaction
      .insert(repoTexts)
      .values(
        copies
          .slice(from, from + ROWS_AT_ONCE)
          .map((copy) => toRow(shelf, repoId, copy)),
      )
      .onConflictDoUpdate({
        target: [
          repoTexts.userId,
          repoTexts.folder,
          repoTexts.repoId,
          repoTexts.path,
        ],
        set: {
          blob: sql`excluded.blob`,
          encryptedText: sql`excluded.encrypted_text`,
          encryptedAbout: sql`excluded.encrypted_about`,
          approvedBlob: sql`excluded.approved_blob`,
          encryptedApproved: sql`excluded.encrypted_approved`,
          firstBlob: sql`excluded.first_blob`,
          changedIn: sql`excluded.changed_in`,
          changedAt: sql`excluded.changed_at`,
        },
      });
  }
}

/** Up to where the copy of one repo is read, and what's missing in it. */
export type ReadUpTo = Pick<
  Folder,
  "branch" | "pushedAt" | "commit" | "tree" | "problem"
>;

/**
 * A turn excludes competing refreshes and local commits. Lock and reread
 * changed paths so an acceptance during the provider call is preserved.
 * A file outside this set must never be rewritten or removed by the merge.
 */
export const saveFolder = (
  turn: Turn,
  repoId: number,
  upTo: ReadUpTo,
  changes?: {
    paths: string[];
    merge: (copies: readonly Copy[]) => readonly Copy[];
  },
) =>
  inTurn(turn, async (transaction) => {
    if (changes) {
      const rows = await transaction
        .select()
        .from(repoTexts)
        .where(
          and(inRepo(turn, repoId), inArray(repoTexts.path, changes.paths)),
        )
        .for("update");
      const before = rows.map(toCopy);
      const kept = await listKept(transaction, turn, repoId, before);
      const touched = new Set(changes.paths);
      const after = changes.merge([
        ...before,
        ...kept.filter((copy) => touched.has(copy.path)),
      ]);
      if (after.some((copy) => !touched.has(copy.path)))
        throw new Error("Unexpected path in a repository update.");
      const paths = new Set(after.map(({ path }) => path));
      const over = before.filter(({ path }) => !paths.has(path));
      if (over.length > 0) {
        await transaction.delete(repoTexts).where(
          and(
            inRepo(turn, repoId),
            inArray(
              repoTexts.path,
              over.map(({ path }) => path),
            ),
          ),
        );
      }
      const known = new Set(before);
      const changed = after.filter((copy) => !known.has(copy));
      await saveCopies(transaction, turn, repoId, changed);
      await transaction.delete(keptApprovals).where(isKeptIn(turn, repoId));
    }
    await transaction
      .update(repoFolders)
      .set({ ...upTo, readAt: now, skippedAt: null })
      .where(isFolder(turn, repoId));
    return true;
  });

/** One commit that the site made in a repo. */
export interface OwnCommit {
  /** The one right before it. */
  readonly onto: string;
  readonly commit: string;
}

/** From now on, a look that's under way changes nothing any more: it knows less than whoever calls this. */
const overtake = (
  transaction: Transaction,
  shelf: Shelf,
  more?: { lookedAt: Date },
) =>
  transaction
    .update(repoLooks)
    .set({ turn: randomUUID(), ...more })
    .where(onShelf(repoLooks, shelf));

/** Until the end, nobody else changes this file's copy. */
async function lockCopy(
  transaction: Transaction,
  shelf: Shelf,
  { repoId, path }: FilePlace,
): Promise<Copy | undefined> {
  const [row] = await transaction
    .select()
    .from(repoTexts)
    .where(and(inRepo(shelf, repoId), eq(repoTexts.path, path)))
    .for("update");
  return row && toCopy(row);
}

/**
 * For one file, right after the site saved it in the repo. The next look reads
 * the repo in any case. `change` gets what the copy has, and whether that's
 * from right before this commit. It returns what the copy should have, or
 * undefined to leave it to that look.
 */
export const changeCopy = (
  shelf: Shelf,
  at: FilePlace,
  { onto, commit }: OwnCommit,
  change: (copy: Copy | undefined, isNext: boolean) => Copy | undefined,
): Promise<void> =>
  db().transaction(async (transaction) => {
    // Nobody makes a copy again that was deleted together with the connection.
    await overtake(transaction, shelf, { lookedAt: LONG_AGO });
    const [folder] = await transaction
      .update(repoFolders)
      .set({ pushedAt: null, tree: "" })
      .where(isFolder(shelf, at.repoId))
      .returning({ commit: repoFolders.commit });
    if (!folder) return;
    const isNext = folder.commit === onto;
    const changed = change(await lockCopy(transaction, shelf, at), isNext);
    if (!changed) return;
    await saveCopies(transaction, shelf, at.repoId, [changed]);
    // Only together with the text, because the next save goes by it.
    if (isNext) {
      await transaction
        .update(repoFolders)
        .set({ commit })
        .where(isFolder(shelf, at.repoId));
    }
  });

/** For one file, when the owner has approved something that got into the repo without us. `change` gets what the copy has of it, and only changes what they approved. */
export const changeApproved = (
  shelf: Shelf,
  at: FilePlace,
  change: (copy: Copy | undefined) => Copy,
): Promise<void> =>
  db().transaction(async (transaction) => {
    await overtake(transaction, shelf);
    const [folder] = await transaction
      .select({ repoId: repoFolders.repoId })
      .from(repoFolders)
      .where(isFolder(shelf, at.repoId))
      .for("update");
    // Nobody makes a copy again that was deleted together with the connection.
    if (!folder) return;
    const copy = await lockCopy(transaction, shelf, at);
    const changed = change(copy);
    if (changed.approvedBlob === (copy?.approvedBlob ?? null)) return;
    await saveCopies(transaction, shelf, at.repoId, [changed]);
  });

/** Those that a look had no time for. The next one begins with them. */
export const noteSkipped = (turn: Turn, repoIds: readonly number[]) =>
  inTurn(turn, async (transaction) => {
    await transaction
      .update(repoFolders)
      .set({ skippedAt: now })
      .where(
        and(
          onShelf(repoFolders, turn),
          inArray(repoFolders.repoId, [...repoIds]),
          isNull(repoFolders.skippedAt),
        ),
      );
    return true;
  });

/** Why a repo couldn't be read. The copy stays as it is, and the next look tries again. */
export const noteProblem = (turn: Turn, repoId: number, problem: string) =>
  inTurn(turn, async (transaction) => {
    await transaction
      .update(repoFolders)
      .set({ problem, skippedAt: null })
      .where(
        and(
          isFolder(turn, repoId),
          or(
            sql`${repoFolders.problem} is distinct from ${problem}`,
            isNotNull(repoFolders.skippedAt),
          ),
        ),
      );
    return true;
  });

/** All files of the repos that are on, without their texts. */
export async function listAbout(shelf: Shelf): Promise<(About & FilePlace)[]> {
  const rows = await db()
    .select(aboutColumns)
    .from(repoTexts)
    .where(shownTexts(shelf));
  return rows.map((row) => ({ ...toAbout(row), repoId: row.repoId }));
}

/** A provider comparison needs only paths and blob IDs. */
export async function listKnown(shelf: Shelf, repoId: number) {
  const { path, blob, approvedBlob } = repoTexts;
  const copies = await db()
    .select({ path, blob, approvedBlob })
    .from(repoTexts)
    .where(inRepo(shelf, repoId));
  return [...copies, ...(await listKept(db(), shelf, repoId, copies))];
}

/**
 * One file with its text, and with what the owner approved if that's another
 * one. `commit` is the one that the copy of its repo is from, whether or not
 * there's such a file. It's null while nothing was read, and for an empty repo.
 */
export async function readCopy(shelf: Shelf, { repoId, path }: FilePlace) {
  // In one step, or a look could come between the two.
  const [found] = await db()
    .select({ commit: repoFolders.commit, row: repoTexts })
    .from(repoFolders)
    .leftJoin(
      repoTexts,
      and(
        eq(repoTexts.userId, repoFolders.userId),
        eq(repoTexts.folder, repoFolders.folder),
        eq(repoTexts.repoId, repoFolders.repoId),
        eq(repoTexts.path, path),
      ),
    )
    .where(and(isFolder(shelf, repoId), isOn(repoFolders)));
  const { commit = null, row } = found ?? {};
  if (!row) return { commit, copy: undefined };
  const { blob, approvedBlob, encryptedText, encryptedApproved } = row;
  const copy = {
    ...toAbout(row),
    repoId,
    text: openText(shelf, repoId, blob, encryptedText),
    approved: openText(shelf, repoId, approvedBlob, encryptedApproved),
  };
  return { commit, copy };
}

/** How many of the files in these repos the owner never approved. */
export async function countUnapproved(
  shelf: Shelf,
  repoIds: readonly number[],
): Promise<number> {
  return db().$count(
    repoTexts,
    and(
      shownTexts(shelf),
      inArray(repoTexts.repoId, [...repoIds]),
      isNull(repoTexts.approvedBlob),
    ),
  );
}

/** Which text of a file: the one in the repo, or the one that the owner approved last. */
export type Version = "repo" | "approved";

/** One text of each of these files, by the ID of what's in it. */
export async function readTexts(
  shelf: Shelf,
  places: readonly FilePlace[],
  version: Version,
): Promise<{ repoId: number; blob: string; text: string }[]> {
  const byRepo = Map.groupBy(places, ({ repoId }) => repoId);
  if (byRepo.size === 0) return [];
  const { repoId, path, blob, approvedBlob } = repoTexts;
  const { encryptedText, encryptedApproved } = repoTexts;
  const wanted =
    version === "repo"
      ? { repoId, blob, sealed: encryptedText }
      : {
          ...{ repoId, blob: approvedBlob },
          sealed: sql<
            string | null
          >`case when ${blob} = ${approvedBlob} then ${encryptedText} else ${encryptedApproved} end`,
        };
  const rows = await db()
    .select(wanted)
    .from(repoTexts)
    .where(
      and(
        shownTexts(shelf),
        or(
          ...[...byRepo].map(([id, inIt]) =>
            and(
              eq(repoId, id),
              inArray(
                path,
                inIt.map((each) => each.path),
              ),
            ),
          ),
        ),
      ),
    );
  return rows.flatMap((row) => {
    const text = openText(shelf, row.repoId, row.blob, row.sealed);
    return text === undefined || row.blob === null
      ? []
      : [{ repoId: row.repoId, blob: row.blob, text }];
  });
}

/**
 * The owner accepts a file as they saw it, by the ID of what's in it, or that
 * it's gone. False when it isn't like that any more, and then nothing changes.
 */
export async function acceptCopy(
  shelf: Shelf,
  { repoId, path }: FilePlace,
  blob: string | null,
  review?: {
    readonly previous: string | null;
    readonly commit: string | null;
  } & (
    | { readonly save: SaveDelegation }
    | { readonly transaction: Transaction }
  ),
): Promise<boolean> {
  const isFile = and(
    inRepo(shelf, repoId),
    isOn(repoTexts),
    eq(repoTexts.path, path),
    review &&
      sql`${repoTexts.approvedBlob} is not distinct from ${review.previous}::text`,
    review &&
      sql`${repoTexts.changedIn} is not distinct from ${review.commit}::text`,
    review && sql`${repoTexts.blob} is distinct from ${repoTexts.approvedBlob}`,
    review &&
      notExists(
        db()
          .select({ repoId: repoFolders.repoId })
          .from(repoFolders)
          .where(
            and(isFolder(shelf, repoId), isNotNull(repoFolders.goneSince)),
          ),
      ),
  );
  const save = async (
    database: Pick<ReturnType<typeof db>, "delete" | "update">,
  ) => {
    const accepted =
      blob === null
        ? await database
            .delete(repoTexts)
            .where(and(isFile, isNull(repoTexts.blob)))
            .returning({ path: repoTexts.path })
        : await database
            .update(repoTexts)
            .set({ approvedBlob: blob, encryptedApproved: null })
            .where(and(isFile, eq(repoTexts.blob, blob)))
            .returning({ path: repoTexts.path });
    return accepted.length > 0;
  };
  if (!review) return save(db());
  if ("transaction" in review) return save(review.transaction);
  return db().transaction(async (transaction) => {
    if (!(await save(transaction))) return false;
    await review.save(transaction);
    return true;
  });
}

/**
 * Right after the owner switched a repo on or off, so the next look doesn't
 * wait. One that's on again is as it was before, and that look brings it up to
 * date.
 */
export const noteSwitched = (
  shelf: Shelf,
  repoId: number,
  isOnNow: boolean,
): Promise<void> =>
  db().transaction(async (transaction) => {
    await overtake(transaction, shelf, { lookedAt: LONG_AGO });
    if (!isOnNow) return;
    await transaction
      .update(repoFolders)
      .set({ goneSince: null, pushedAt: null })
      .where(isFolder(shelf, repoId));
  });

/** How many files the owner approved in each repo, also in those that are off. Nothing else about those. */
export async function countApproved(
  shelf: Shelf,
): Promise<ReadonlyMap<number, number>> {
  const [inCopies, kept] = await Promise.all([
    db()
      .select({ repoId: repoTexts.repoId, many: count() })
      .from(repoTexts)
      .where(and(onShelf(repoTexts, shelf), isNotNull(repoTexts.approvedBlob)))
      .groupBy(repoTexts.repoId),
    // Those of a copy that was deleted, which count again once there's a new one.
    db()
      .select({ repoId: keptApprovals.repoId, many: count() })
      .from(keptApprovals)
      .where(onShelf(keptApprovals, shelf))
      .groupBy(keptApprovals.repoId),
  ]);
  const all = new Map<number, number>();
  for (const { repoId, many } of [...inCopies, ...kept]) {
    all.set(repoId, (all.get(repoId) ?? 0) + many);
  }
  return all;
}

/** Everybody who ever looked at such a folder. */
export async function listLookers(folder: string): Promise<string[]> {
  const rows = await db()
    .select({ userId: repoLooks.userId })
    .from(repoLooks)
    .where(eq(repoLooks.folder, folder));
  return rows.map(({ userId }) => userId);
}

/** Notes that a look only brought the copy up to date, and that somebody has to see what that means for Approvals. */
export async function leaveForLater(shelf: Shelf): Promise<void> {
  await db()
    .update(repoLooks)
    .set({ hasLeftovers: true })
    .where(onShelf(repoLooks, shelf));
}

/** Whether there was something left to see to. Whoever gets a yes does it, and nobody else gets one. */
export async function takeLeftovers(shelf: Shelf): Promise<boolean> {
  const taken = await db()
    .update(repoLooks)
    .set({ hasLeftovers: false })
    .where(and(onShelf(repoLooks, shelf), repoLooks.hasLeftovers))
    .returning({ userId: repoLooks.userId });
  return taken.length > 0;
}

/** Whose looks left something. */
export async function listLeftovers(folder: string): Promise<string[]> {
  const rows = await db()
    .select({ userId: repoLooks.userId })
    .from(repoLooks)
    .where(and(eq(repoLooks.folder, folder), repoLooks.hasLeftovers));
  return rows.map(({ userId }) => userId);
}

/**
 * Deletes the copy of these repos with all of its words. It keeps where each
 * file was that the owner approved, and the ID of what they approved. Without
 * that, whatever changed until the repo is read again would look like it came
 * with it, and nobody would see that it changed.
 */
async function deleteCopies(
  transaction: Transaction,
  which: SQL,
): Promise<void> {
  const { userId, folder, repoId } = repoFolders;
  // Before the files in them, as in `changeCopy`, so neither waits for the other.
  await transaction
    .select({ repoId })
    .from(repoFolders)
    .where(which)
    .for("update");
  const gone = await transaction
    .delete(repoTexts)
    .where(
      sql`(${repoTexts.userId}, ${repoTexts.folder}, ${repoTexts.repoId}) in (select ${userId}, ${folder}, ${repoId} from ${repoFolders} where ${which})`,
    )
    .returning({
      userId: repoTexts.userId,
      folder: repoTexts.folder,
      repoId: repoTexts.repoId,
      path: repoTexts.path,
      blob: repoTexts.approvedBlob,
    });
  const kept = gone.flatMap(({ blob, ...at }) =>
    blob === null ? [] : [{ ...at, blob }],
  );
  for (let from = 0; from < kept.length; from += ROWS_AT_ONCE) {
    await transaction
      .insert(keptApprovals)
      .values(kept.slice(from, from + ROWS_AT_ONCE))
      .onConflictDoUpdate({
        target: [
          keptApprovals.userId,
          keptApprovals.folder,
          keptApprovals.repoId,
          keptApprovals.path,
        ],
        set: { blob: sql`excluded.blob` },
      });
  }
  await transaction.delete(repoFolders).where(which);
}

/** Together with the connection to GitHub. A look that's under way then saves nothing any more. */
export async function forgetRepoTexts(
  transaction: Transaction,
  userId: string,
): Promise<void> {
  await transaction.delete(repoLooks).where(eq(repoLooks.userId, userId));
  await deleteCopies(transaction, eq(repoFolders.userId, userId));
}

/**
 * For a copy that's only of one repo, such as the owner's rules: that repo, also
 * while it's off. Undefined before they picked one.
 */
export async function readPicked(shelf: Shelf): Promise<Folder | undefined> {
  const [row] = await db()
    .select()
    .from(repoFolders)
    .where(onShelf(repoFolders, shelf));
  if (!row) return undefined;
  const { userId, folder, ...repo } = row;
  return repo;
}

/** Deletes such a copy of every other repo. What the owner approved there stays, by its ID. */
export const forgetOthers = (turn: Turn, repoId: number) =>
  inTurn(turn, async (transaction) => {
    const others = and(
      onShelf(repoFolders, turn),
      ne(repoFolders.repoId, repoId),
    );
    if (others) await deleteCopies(transaction, others);
    return true;
  });

/** Deletes the copy of repos that are gone or off for long enough. */
export async function tidyRepoTexts(): Promise<void> {
  const isLongGone = sql`${repoFolders.goneSince} < now() - make_interval(days => ${DAYS_GONE})`;
  await db().transaction(async (transaction) => {
    // The pick goes with the copy. Without the copy, its old name would count as on again.
    await transaction
      .delete(connectionPicks)
      .where(
        and(
          eq(connectionPicks.service, "github"),
          sql`(${connectionPicks.userId}, ${connectionPicks.itemId}) in (select ${repoFolders.userId}, ${repoFolders.repoId}::text from ${repoFolders} where ${isLongGone})`,
        ),
      );
    await deleteCopies(transaction, isLongGone);
  });
}
