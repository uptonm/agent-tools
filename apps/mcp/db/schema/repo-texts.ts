import {
  bigint,
  boolean,
  foreignKey,
  pgTable,
  primaryKey,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { time } from "./time";

/**
 * A copy of one folder in every repo that GitHub is connected to, such as
 * `docs/specs`. The repo counts: this is for the list, the search, and to tell
 * what changed there since the owner last approved it.
 */

/** When somebody last looked at GitHub. Only whoever has the turn may write to the copy. */
export const repoLooks = pgTable(
  "repo_looks",
  {
    userId: text("user_id").notNull(),
    folder: text("folder").notNull(),
    /** Another one for each look, so an older one that's still under way changes nothing any more. */
    turn: uuid("turn").notNull(),
    lookedAt: time("looked_at").notNull(),
    /** Set when an agent that only reads made the look: what's new still has to be compared with what waits in Approvals. */
    hasLeftovers: boolean("has_leftovers").notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.userId, table.folder] })],
);

/** The folder in one repo, also when that repo doesn't have it. */
export const repoFolders = pgTable(
  "repo_folders",
  {
    userId: text("user_id").notNull(),
    folder: text("folder").notNull(),
    /** GitHub's own, which stays the same when the repo gets another name. */
    repoId: bigint("repo_id", { mode: "number" }).notNull(),
    /** As owner/name. */
    name: text("name").notNull(),
    branch: text("branch").notNull(),
    isArchived: boolean("is_archived").notNull(),
    /** The push that the copy is up to date with. Null when the next look has to read it in any case. */
    pushedAt: time("pushed_at"),
    /** The commit that the copy is from. Null for a repo without one. */
    commit: text("commit"),
    /** GitHub's ID of all that's in the folder. Null when there's no such folder, and empty after the site saved something in it. */
    tree: text("tree"),
    /** Null until all of it was read once. */
    readAt: time("read_at"),
    /** Why the last look couldn't read it, or not all of it, in words for the owner. */
    problem: text("problem"),
    /** Since when it waits to be read, because a look had no time left for it. */
    skippedAt: time("skipped_at"),
    /** Since when a look doesn't find the repo any more: it isn't on GitHub's list, or the owner switched it off. */
    goneSince: time("gone_since"),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.folder, table.repoId] }),
  ],
);

/**
 * One file. It's marked for the owner while `blob` and `approvedBlob` differ:
 * without the first, it was deleted in the repo, and without the second, it's new.
 */
export const repoTexts = pgTable(
  "repo_texts",
  {
    userId: text("user_id").notNull(),
    folder: text("folder").notNull(),
    repoId: bigint("repo_id", { mode: "number" }).notNull(),
    /** From the top of the repo. */
    path: text("path").notNull(),
    /** GitHub's ID of what's in the file. */
    blob: text("blob"),
    /** Null for a file that's gone, or that can't be shown. */
    encryptedText: text("encrypted_text"),
    /** What the list says about it: its heading, the approved one while that's another text's, and who changed it last. */
    encryptedAbout: text("encrypted_about").notNull(),
    /** The ID of what the owner last approved. */
    approvedBlob: text("approved_blob"),
    /** That text, while it's another one than the file has. */
    encryptedApproved: text("encrypted_approved"),
    /** The ID of what was in it when its repo was read for the first time. Nothing goes by it any more, because the owner can accept all that waits at once. */
    firstBlob: text("first_blob"),
    /** The commit that last changed it, and when that was. */
    changedIn: text("changed_in"),
    changedAt: time("changed_at"),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.folder, table.repoId, table.path],
    }),
    foreignKey({
      columns: [table.userId, table.folder, table.repoId],
      foreignColumns: [
        repoFolders.userId,
        repoFolders.folder,
        repoFolders.repoId,
      ],
    }).onDelete("cascade"),
  ],
);

/**
 * What the owner approved in a repo whose copy was deleted, because GitHub was
 * disconnected or the repo was gone for long: only where it was and its ID, and
 * none of its words. These go once the repo is read again and has a copy.
 */
export const keptApprovals = pgTable(
  "kept_approvals",
  {
    userId: text("user_id").notNull(),
    folder: text("folder").notNull(),
    repoId: bigint("repo_id", { mode: "number" }).notNull(),
    path: text("path").notNull(),
    blob: text("blob").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.folder, table.repoId, table.path],
    }),
  ],
);
