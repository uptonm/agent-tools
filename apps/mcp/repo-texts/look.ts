import {
  connect,
  type FolderFile,
  type FolderNow,
  findFolder,
  findLastChange,
  type GithubClient,
  github,
  listAllRepos,
  listMarkdown,
  readBlob,
  type SeenRepo,
} from "@agent-tools/github";
import { ToolError } from "@agent-tools/internal";
import { toolContext } from "../calls/tool-context";
import {
  type FilePlace,
  type Folder,
  giveTurnBack,
  listKnown,
  NOT_READ,
  noteProblem,
  noteRepos,
  noteSkipped,
  type Shelf,
  saveFolder,
  sealText,
  type Turn,
  takeTurn,
} from "../db/repo-texts";
import { traceOf } from "../server/trace";
import { isTooLong, MOST_CHARACTERS } from "../texts/paragraphs";
import { eachOf } from "./each-of";
import { isOverdue } from "./freshness";
import { differences, type FileNow, type Fresh, merge } from "./merge";
import { isPathIn } from "./place";
import { headingOf } from "./title";

/** So nobody who opens a page again and again makes the site ask GitHub each time. */
const SECONDS_BETWEEN = 60;
/** No repo is started after this. The client has 20 seconds for all of its requests, and sends up to 20 at once. */
const PATIENCE_MS = 12_000;
const REPOS_AT_ONCE = 5;
const FILES_AT_ONCE = 10;
/** Up to three requests for each file, and GitHub doesn't like more than 900 a minute. */
const MOST_FILES = 300;
/** A character takes up to 4 bytes, so a bigger file is too long in any case. */
const MOST_BYTES = MOST_CHARACTERS * 4;
/** GitHub says when a push was to the second. Another one in the same second would look the same. */
const SETTLED_MS = 60_000;

export interface Looked {
  /** Files that aren't as they were: new, changed, or not there any more. */
  readonly changed: readonly FilePlace[];
  /** GitHub's IDs of repos where nothing can be saved: it doesn't list them any more, they're archived, or the owner switched them off. */
  readonly closed: readonly number[];
  /** Whether a page that was made before this shows something old. */
  readonly hasNews: boolean;
  /** When a complete provider check began. */
  readonly checkedAt?: number;
}

export interface LookOptions {
  /** Into every repo that has the folder, whether or not GitHub says that somebody pushed. */
  readonly isThorough?: boolean;
  /** Only into this repo, at once and in any case. */
  readonly only?: number;
  /** An answer must fail if this fresh look cannot finish. */
  readonly mustRead?: true;
  /** The owner has Specs open and is checking for changes. */
  readonly isLive?: boolean;
  /** Which files of which repos the copy is of. Without it, the folder's Markdown files in every repo. */
  readonly source?: Source;
}

export interface Source {
  /** Of all repos that are on, those that the copy is of. Asked with the turn, so it can't be out of date when it's saved. */
  repos(all: readonly SeenRepo[]): Promise<readonly SeenRepo[]>;
  /** The newest commit, and an ID of all that the copy is of. Undefined for a repo without a commit. */
  find(client: GithubClient, repoName: string): Promise<FolderNow | undefined>;
  /** Every file that could be one, after `find` gave a `tree`. */
  list(
    client: GithubClient,
    repoName: string,
    tree: string,
  ): Promise<FolderFile[]>;
  /** Whether a file at this path goes into the copy. */
  has(path: string): boolean;
  /** Where the files are, in words for the owner. */
  readonly place: string;
}

const folderSource = (folder: string): Source => ({
  repos: async (all) => all,
  find: (client, repoName) => findFolder(client, repoName, folder),
  list: (client, repoName, tree) =>
    listMarkdown(client, repoName, folder, tree),
  has: (path) => isPathIn(folder, path),
  place: folder,
});

const NOTHING: Looked = { changed: [], closed: [], hasNews: false };

/** Somebody else looks by now, so this one has nothing more to say. */
class Overtaken extends Error {}

function ifOwn<Result>(result: Result | undefined): Result {
  if (result === undefined) throw new Overtaken();
  return result;
}

/** Whether something may be new in a repo since its copy was made. */
function isBehind(repo: SeenRepo, before: Folder | undefined): boolean {
  if (!before) return repo.pushedAt !== null;
  return (
    before.goneSince !== null ||
    before.problem !== null ||
    before.skippedAt !== null ||
    before.branch !== repo.branch ||
    before.pushedAt?.getTime() !== repo.pushedAt?.getTime()
  );
}

/** Those that the last look had no time for are first, and then the latest push. */
const byTurn = (before: ReadonlyMap<number, Folder>) => {
  const waitsSince = ({ id }: SeenRepo) =>
    before.get(id)?.skippedAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
  return (one: SeenRepo, other: SeenRepo) =>
    waitsSince(one) - waitsSince(other) ||
    Number(other.pushedAt) - Number(one.pushedAt);
};

const orNull = <Value>(value: Value | undefined): Value | null => value ?? null;

/** What the owner approved, by its ID. Undefined when GitHub doesn't have it any more, because somebody took it out of the history. */
async function readApproved(
  client: GithubClient,
  repo: SeenRepo,
  file: FileNow,
): Promise<string | undefined> {
  try {
    return await readBlob(client, repo.name, file);
  } catch (error) {
    if (error instanceof ToolError && error.code === "not_found") return;
    throw error;
  }
}

/** What GitHub has to say about each file that isn't as the copy has it. */
async function readFresh(
  client: GithubClient,
  { turn, repo, commit }: { turn: Turn; repo: SeenRepo; commit: string },
  { added, changed, deleted }: ReturnType<typeof differences>,
  bytesOf: (path: string) => number,
): Promise<Map<string, Fresh>> {
  const fresh = new Map<string, Fresh>();
  const toRead = new Map(
    [...added, ...changed.map(({ file }) => file)].map((file) => [
      file.path,
      file,
    ]),
  );
  const approvedOf = new Map(
    [...changed.map(({ copy }) => copy), ...deleted]
      .filter(({ blob }) => blob === NOT_READ)
      .map(({ path, approvedBlob }) => [path, approvedBlob]),
  );
  /** Only what can be shown is in the copy. */
  const toContent = (blob: string, found: string | undefined) =>
    found === undefined || isTooLong(found)
      ? { text: null, heading: null }
      : {
          text: sealText(turn, repo.id, blob, found),
          heading: headingOf(found),
        };
  const paths = [...toRead.keys(), ...deleted.map(({ path }) => path)];
  await eachOf(paths, FILES_AT_ONCE, async (path) => {
    const file = toRead.get(path);
    const isReadable = file && bytesOf(path) <= MOST_BYTES;
    const blob = approvedOf.get(path);
    const isMissing = !!blob && blob !== file?.blob;
    const [last, found, foundApproved] = await Promise.all([
      findLastChange(client, repo.name, path, commit),
      isReadable ? readBlob(client, repo.name, file) : undefined,
      isMissing ? readApproved(client, repo, { path, blob }) : undefined,
    ]);
    const approved = isMissing ? toContent(blob, foundApproved) : undefined;
    fresh.set(path, {
      last: {
        by: orNull(last?.by),
        changedAt: orNull(last?.at),
        changedIn: orNull(last?.commit),
      },
      ...(file && { content: toContent(file.blob, found) }),
      ...(approved && {
        approved: {
          approved: approved.text,
          approvedHeading: approved.heading,
        },
      }),
    });
  });
  return fresh;
}

/** What was read of one repo. */
interface Read {
  /** The files that aren't as they were. */
  readonly paths: readonly string[];
  /** What's missing in the copy, in words for the owner. */
  readonly problem: string | null;
}

/** Brings the copy of one repo up to date. */
async function readRepo(
  { client, source }: { client: GithubClient; source: Source },
  turn: Turn,
  repo: SeenRepo,
  before: Folder | undefined,
  startedAt: number,
): Promise<Read> {
  const now = await source.find(client, repo.name);
  const listNow = () => listKnown(turn, repo.id);
  if (!now && (before?.commit || (await listNow()).length > 0)) {
    throw new ToolError("upstream", `GitHub says that ${repo.name} is empty.`);
  }
  const isSettled =
    repo.pushedAt !== null && repo.pushedAt.getTime() < startedAt - SETTLED_MS;
  const upTo = {
    branch: repo.branch,
    pushedAt: isSettled ? repo.pushedAt : null,
    commit: now?.commit ?? null,
    tree: now?.tree ?? null,
  };
  const isRead = before !== undefined && before.readAt !== null;
  const isSame = isRead && !before.problem && before.tree === now?.tree;
  if (!now || isSame) {
    ifOwn(await saveFolder(turn, repo.id, { ...upTo, problem: null }));
    return { paths: [], problem: null };
  }

  const { commit, tree } = now;
  const all = tree ? await source.list(client, repo.name, tree) : [];
  const files = all.filter(({ path }) => source.has(path));
  const problem = leftOut(all.length - files.length);
  if (files.length > MOST_FILES) {
    throw new ToolError(
      "upstream",
      `${source.place} has ${files.length} files, and only ${MOST_FILES} fit here.`,
    );
  }
  const known = await listNow();
  const found = differences(known, files);
  const bytes = new Map(files.map((file) => [file.path, file.bytes]));
  const fresh = await readFresh(
    client,
    { turn, repo, commit },
    found,
    (path) => bytes.get(path) ?? 0,
  );
  const freshOf = (path: string) => {
    const one = fresh.get(path);
    if (!one) throw new Error("A file changed without the turn.");
    return one;
  };
  const how = { isFirst: !isRead && known.length === 0, freshOf };
  const paths = [...fresh.keys()];
  const changedFiles = files.filter((file) => fresh.has(file.path));
  ifOwn(
    await saveFolder(
      turn,
      repo.id,
      { ...upTo, problem },
      {
        paths,
        merge: (copies) => merge(copies, changedFiles, how),
      },
    ),
  );
  return { paths, problem };
}

/** For files that can't be in the copy. */
function leftOut(many: number): string | null {
  if (many === 0) return null;
  const [files, their] =
    many === 1 ? ["1 file isn't", "its"] : [`${many} files aren't`, "their"];
  return `${files} shown here, because of ${their} path: it's very long, or has characters that nobody can see.`;
}

/** Without a connection there was no look. So the first one after connecting GitHub can be right away. */
async function connectFor(turn: Turn): Promise<GithubClient> {
  try {
    const context = toolContext(turn.userId, github);
    return (await connect(context, "look")).client;
  } catch (error) {
    await giveTurnBack(turn);
    throw error;
  }
}

/**
 * Asks GitHub what's new and brings the copy up to date. One request when
 * nothing is. It does nothing when somebody looked in the last minute, and
 * throws when GitHub doesn't say which repos there are. One repo that can't be
 * read keeps its copy, with a note about why, and the next look tries again. It
 * begins with those that this one had no time for.
 */
export async function look(
  shelf: Shelf,
  {
    isThorough = false,
    only,
    mustRead,
    isLive = false,
    source = folderSource(shelf.folder),
  }: LookOptions = {},
): Promise<Looked> {
  const startedAt = Date.now();
  // Before the connection is read. Disconnecting takes that away first, and
  // then the turn. So a look never makes a copy again after that.
  const isPartial = only !== undefined;
  const turn = await takeTurn(shelf, {
    afterSeconds: isThorough || isPartial ? 0 : isLive ? 19 : SECONDS_BETWEEN,
    isPartial,
  });
  if (!turn) {
    if (mustRead)
      throw new ToolError(
        "upstream",
        "The repo couldn't be checked right now.",
      );
    return NOTHING;
  }
  const client = await connectFor(turn);
  const changed: FilePlace[] = [];
  let closed: readonly number[] = [];
  let hasNews = false;
  let complete = true;
  try {
    // With nothing on, there's nothing that GitHub may be asked. Then all of the copy is of repos that are off.
    const listed = client.countOn() > 0 ? await listAllRepos(client) : [];
    const repos = await source.repos(listed);
    const noted = ifOwn(await noteRepos(turn, repos));
    const archived = repos.filter(({ isArchived }) => isArchived);
    closed = [...noted.gone, ...archived.map(({ id }) => id)];
    hasNews =
      noted.gone.some((id) => !noted.before.get(id)?.goneSince) ||
      archived.some(({ id }) => noted.before.get(id)?.isArchived === false);
    const behind = repos
      .filter((repo) => {
        if (isPartial) return repo.id === only;
        const before = noted.before.get(repo.id);
        return (
          isBehind(repo, before) ||
          (before?.tree && (isThorough || isOverdue(before.readAt, startedAt)))
        );
      })
      .toSorted(byTurn(noted.before));

    let isOver = false;
    const skipped: number[] = [];
    await eachOf(behind, REPOS_AT_ONCE, async (repo) => {
      const before = noted.before.get(repo.id);
      if (isOver || Date.now() - startedAt > PATIENCE_MS) {
        complete = false;
        skipped.push(repo.id);
        hasNews ||= !before?.skippedAt;
        return;
      }
      try {
        const from = { client, source };
        const read = await readRepo(from, turn, repo, before, startedAt);
        const { paths, problem } = read;
        if (problem) complete = false;
        changed.push(...paths.map((path) => ({ repoId: repo.id, path })));
        hasNews ||=
          paths.length > 0 ||
          (before !== undefined &&
            isOverdue(before.readAt, startedAt) &&
            problem === null) ||
          !!before?.skippedAt ||
          orNull(before?.problem) !== problem;
      } catch (error) {
        if (error instanceof Overtaken || mustRead) throw error;
        complete = false;
        const isKnown = error instanceof ToolError;
        if (!isKnown) console.error(`A look at a repo: ${traceOf(error)}`);
        // Asking on would only make it take longer.
        isOver ||= isKnown && error.code === "rate_limited";
        const problem = isKnown ? error.message : "It couldn't be read.";
        ifOwn(await noteProblem(turn, repo.id, problem));
        hasNews ||= before?.problem !== problem;
      }
    });
    if (skipped.length > 0) {
      if (mustRead)
        throw new ToolError(
          "upstream",
          "The repo couldn't be checked right now.",
        );
      ifOwn(await noteSkipped(turn, skipped));
    }
  } catch (error) {
    if (!(error instanceof Overtaken)) throw error;
    complete = false;
    if (mustRead)
      throw new ToolError(
        "upstream",
        "Another look took over before the repo could be checked.",
      );
  }
  return {
    changed,
    closed,
    hasNews,
    ...(isLive && complete && { checkedAt: startedAt }),
  };
}
