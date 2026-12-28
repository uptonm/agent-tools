import { createHash } from "node:crypto";
import {
  connect,
  findFileAndFolder,
  github,
  listAllRepos,
  listMarkdown,
  type SeenRepo,
} from "@agent-tools/github";
import { ToolError } from "@agent-tools/internal";
import { toolContext } from "../calls/tool-context";
import {
  acceptCopy,
  type Folder,
  forgetOthers,
  giveTurnBack,
  listAbout,
  listLookers,
  noteRepos,
  noteSwitched,
  readPicked,
  type Shelf,
  takeTurn,
} from "../db/repo-texts";
import { notifyRuleSuggestion } from "../notify/notify";
import { look, type Source } from "../repo-texts/look";
import { openTexts } from "../repo-texts/opened";
import { type PutBack, putBack } from "../repo-texts/save";
import { note } from "../server/note";
import { compare } from "../texts/compare";
import {
  isRulesPath,
  lengthOf,
  MOST_RULES,
  RULES_FILE,
  RULES_FOLDER,
  SKILLS_FOLDER,
  skillOf,
} from "./files";

/**
 * The owner's rules and skills: a copy of one repo of theirs, kept like the
 * specs are. Only what they accepted reaches a run. GitHub can't make sure that
 * only they change the files, because their agents use their sign-in there.
 */

const shelfOf = (userId: string): Shelf => ({ userId, folder: RULES_FOLDER });

function instructions(shelf: Shelf): Source {
  type Found = NonNullable<Awaited<ReturnType<typeof findFileAndFolder>>>;
  /** By `tree`, for `list`. */
  const found = new Map<string, Found>();
  return {
    repos: async (all) => {
      const picked = await readPicked(shelf);
      return all.filter(({ id }) => id === picked?.repoId);
    },
    find: async (client, repoName) => {
      const now = await findFileAndFolder(
        client,
        repoName,
        RULES_FILE,
        SKILLS_FOLDER,
      );
      if (now?.tree) found.set(now.tree, now);
      return now;
    },
    list: async (client, repoName, tree) => {
      const { file, folderTree } = found.get(tree) ?? {};
      const under = folderTree
        ? await listMarkdown(client, repoName, SKILLS_FOLDER, folderTree)
        : [];
      // Other Markdown next to a skill is nothing to warn about.
      const skills = under.filter(({ path }) =>
        /^skills\/[^/]+\/SKILL\.md$/.test(path),
      );
      return file ? [file, ...skills] : skills;
    },
    has: isRulesPath,
    place: "The repo",
  };
}

/**
 * Brings the copy up to date, at most once a minute. With `isNow`, at once, and
 * it fails when GitHub can't be asked.
 */
export async function lookAtRules(
  userId: string,
  { isNow = false, isThorough = false, isPicking = false } = {},
): Promise<void> {
  const shelf = shelfOf(userId);
  const picked = await readPicked(shelf);
  if (!picked) return;
  const { changed } = await look(shelf, {
    source: instructions(shelf),
    isThorough,
    ...(isNow && { only: picked.repoId, mustRead: true }),
  });
  if (isPicking || !changed.some(({ path }) => path === RULES_FILE)) return;
  await note("the suggested rule change", async () => {
    const id = await pendingRuleId(shelf);
    if (id)
      notifyRuleSuggestion(userId, {
        id,
        stillRelevant: async () => (await pendingRuleId(shelf)) === id,
      });
  });
}

async function pendingRuleId(shelf: Shelf): Promise<string | undefined> {
  const picked = await readPicked(shelf);
  if (!picked || picked.goneSince !== null || picked.isArchived) return;
  const file = (await listAbout(shelf)).find(
    ({ repoId, path }) => repoId === picked.repoId && path === RULES_FILE,
  );
  if (!file || file.blob === file.approvedBlob) return;
  const hash = createHash("sha256")
    .update(
      JSON.stringify([
        shelf.userId,
        RULES_FOLDER,
        file.repoId,
        file.blob,
        file.changedIn,
      ]),
    )
    .digest("hex");
  // The notification log uses UUIDs. The same revision always claims the same row.
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

/** Finds suggestions even when the owner hasn't opened Rules and skills. */
export async function lookAtAllRules(): Promise<void> {
  for (const userId of await listLookers(RULES_FOLDER)) {
    await note(
      "the daily look at rules",
      () => lookAtRules(userId, { isThorough: true }),
      {
        patienceMs: 25_000,
      },
    );
  }
}

/**
 * After the owner switched a repo on or off. One that's on again counts for the
 * next run at once, without anybody opening the page first.
 */
export const repoSwitched = (userId: string, repoId: number, isOn: boolean) =>
  noteSwitched(shelfOf(userId), repoId, isOn);

/** The repos that can hold them: private, not archived, and switched on for Agent Tools. */
export async function listChoices(userId: string): Promise<SeenRepo[]> {
  const { client } = await connect(toolContext(userId, github), "look");
  const all = client.countOn() > 0 ? await listAllRepos(client) : [];
  return all
    .filter(({ isPrivate, isArchived }) => isPrivate && !isArchived)
    .toSorted((one, other) => one.name.localeCompare(other.name, "en"));
}

/** Only for the owner's own page. */
export async function pickRepo(userId: string, repoId: number): Promise<void> {
  const repo = (await listChoices(userId)).find(({ id }) => id === repoId);
  if (!repo) {
    throw new ToolError(
      "not_found",
      "That isn't a private repo that's switched on for Agent Tools.",
    );
  }
  const shelf = shelfOf(userId);
  const turn = await takeTurn(shelf);
  if (!turn) throw new ToolError("upstream", "Try again in a moment.");
  await forgetOthers(turn, repo.id);
  await noteRepos(turn, [repo]);
  await giveTurnBack(turn);
  await lookAtRules(userId, { isNow: true, isPicking: true });
}

export type Mark = "new" | "changed" | "deleted";

export interface RuleFile {
  readonly repoId: number;
  readonly path: string;
  /** Undefined for the rules. */
  readonly skill: string | undefined;
  /** Why it waits for the owner. */
  readonly mark: Mark | undefined;
  /** GitHub's ID of what's in the repo, and of what the owner accepted. */
  readonly blob: string | null;
  readonly approvedBlob: string | null;
  readonly changedIn: string | null;
  readonly by: string | null;
  readonly changedAt: Date | null;
  /** What the repo has. Only for the owner: nobody else gets it before they accept it. */
  readonly text: string | undefined;
  /** What they accepted. */
  readonly approved: string | undefined;
}

export interface Rules {
  /** Undefined before the owner picked one. */
  readonly repo: Folder | undefined;
  /** The rules first, then the skills by name. */
  readonly files: readonly RuleFile[];
}

function markOf(
  blob: string | null,
  approvedBlob: string | null,
): Mark | undefined {
  if (blob === null) return "deleted";
  if (approvedBlob === null) return "new";
  return blob === approvedBlob ? undefined : "changed";
}

/** Both versions of every file, from the copy. It asks GitHub nothing. */
export async function readRules(userId: string): Promise<Rules> {
  const shelf = shelfOf(userId);
  const [repo, all] = await Promise.all([readPicked(shelf), listAbout(shelf)]);
  // Of a repo that's gone, nothing counts, and `listAbout` leaves out one that's off.
  const about =
    repo && repo.goneSince === null
      ? all.filter(
          ({ repoId, path }) => repoId === repo.repoId && isRulesPath(path),
        )
      : [];
  const accepted = about.map((file) => ({ ...file, blob: file.approvedBlob }));
  const [texts, approved] = await Promise.all([
    openTexts(shelf, about, "repo"),
    openTexts(shelf, accepted, "approved"),
  ]);
  const approvedOf = new Map(
    [...approved].map(([{ path }, text]) => [path, text]),
  );
  const files = about.map((file) => {
    const { repoId, path, blob, approvedBlob, changedIn, by, changedAt } = file;
    return {
      ...{ repoId, path, blob, approvedBlob, changedIn, by, changedAt },
      skill: skillOf(path),
      mark: markOf(blob, approvedBlob),
      text: texts.get(file),
      approved: approvedOf.get(path),
    };
  });
  return {
    repo,
    files: files.toSorted(
      (one, other) =>
        Number(one.skill !== undefined) - Number(other.skill !== undefined) ||
        one.path.localeCompare(other.path, "en"),
    ),
  };
}

/** For what the owner saw, so a yes is never for anything else. */
export const versionOf = ({
  repoId,
  path,
  blob,
  approvedBlob,
  changedIn,
}: RuleFile): string =>
  createHash("sha256")
    .update(JSON.stringify([repoId, path, blob, approvedBlob, changedIn]))
    .digest("hex");

/** Why the owner can't accept a file as it is, in words for them. Undefined when they can. */
export function whyNotAccept(file: RuleFile): string | undefined {
  if (file.blob === null) return undefined;
  if (
    file.text === undefined ||
    compare(file.approved ?? "", file.text).missing
  ) {
    return "It's too long to be shown here in full, so it can't be accepted. Make it shorter in the repo.";
  }
  if (file.path === RULES_FILE && lengthOf(file.text) > MOST_RULES) {
    const most = MOST_RULES.toLocaleString("en-US");
    const many = lengthOf(file.text).toLocaleString("en-US");
    return `Your rules are full: they have at most ${most} characters, and this has ${many}. Move what's longer into a skill, or into a repo's AGENTS.md.`;
  }
  return undefined;
}

const CHANGED =
  "It has changed since you opened this page. Look at what changed again.";

/** Only for the owner's own page. Words for them when it didn't happen. */
export async function accept(
  userId: string,
  path: string,
  version: string,
): Promise<string | undefined> {
  await lookAtRules(userId, { isNow: true });
  const { files } = await readRules(userId);
  const file = files.find((each) => each.path === path);
  if (!file?.mark || versionOf(file) !== version) return CHANGED;
  const why = whyNotAccept(file);
  if (why) return why;
  const isDone = await acceptCopy(shelfOf(userId), file, file.blob);
  return isDone ? undefined : CHANGED;
}

/**
 * Makes a file in the repo what the owner last accepted, by what they saw: the
 * ID of what's in it, or null when it was deleted. Only for the owner's own
 * page.
 */
export async function putItBack(
  userId: string,
  path: string,
  blob: string | null,
): Promise<PutBack> {
  const shelf = shelfOf(userId);
  const picked = await readPicked(shelf);
  if (!picked || !isRulesPath(path)) return false;
  return putBack(shelf, { repoId: picked.repoId, path }, blob, () =>
    lookAtRules(userId, { isNow: true }),
  );
}
