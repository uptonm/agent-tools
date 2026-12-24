import {
  connect,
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
  listAbout,
  noteProblem,
  noteRepos,
  type Shelf,
  saveFolder,
  sealText,
  type Turn,
  takeTurn,
} from "../db/repo-texts";
import { traceOf } from "../server/trace";
import { isTooLong, MOST_CHARACTERS } from "../texts/paragraphs";
import { eachOf } from "./each-of";
import { differences, type Fresh, merge } from "./merge";
import { headingOf } from "./title";

/** So nobody who opens a page again and again makes the site ask GitHub each time. */
const SECONDS_BETWEEN = 60;
/** No repo is started after this. The client has 20 seconds for all of its requests. */
const PATIENCE_MS = 12_000;
/** GitHub takes up to 100 at once from all of us. */
const REPOS_AT_ONCE = 5;
const FILES_AT_ONCE = 10;
/** Two requests for each file, and GitHub doesn't like more than 900 a minute. */
const MOST_FILES = 300;
/** A character takes up to 4 bytes, so a bigger file is too long in any case. */
const MOST_BYTES = MOST_CHARACTERS * 4;
/** GitHub says when a push was to the second. Another one in the same second would look the same. */
const SETTLED_MS = 60_000;

export interface Looked {
  /** Files that aren't as they were: new, changed, or not there any more. */
  readonly changed: readonly FilePlace[];
  /** GitHub's IDs of repos where nothing can be saved: it doesn't list them any more, or they're archived. */
  readonly closed: readonly number[];
  /** Whether a page that was made before this shows something old. */
  readonly hasNews: boolean;
}

export interface LookOptions {
  /** Into every repo that has the folder, whether or not GitHub says that somebody pushed. */
  readonly isThorough?: boolean;
  /** Only into this repo, at once and in any case. */
  readonly only?: number;
}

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
    before.branch !== repo.branch ||
    before.pushedAt?.getTime() !== repo.pushedAt?.getTime()
  );
}

const orNull = <Value>(value: Value | undefined): Value | null => value ?? null;

/** What GitHub has to say about each file that isn't as the copy has it. */
async function readFresh(
  client: GithubClient,
  { turn, repo, commit }: { turn: Turn; repo: SeenRepo; commit: string },
  { added, changed, moved, deleted }: ReturnType<typeof differences>,
  bytesOf: (path: string) => number,
): Promise<Map<string, Fresh>> {
  const fresh = new Map<string, Fresh>();
  const toRead = new Map(
    [...added, ...changed.map(({ file }) => file)].map((file) => [
      file.path,
      file,
    ]),
  );
  const paths = [
    ...toRead.keys(),
    ...moved.map(({ file }) => file.path),
    ...deleted.map(({ path }) => path),
  ];
  await eachOf(paths, FILES_AT_ONCE, async (path) => {
    const file = toRead.get(path);
    const isReadable = file && bytesOf(path) <= MOST_BYTES;
    const [last, found] = await Promise.all([
      findLastChange(client, repo.name, path, commit),
      isReadable ? readBlob(client, repo.name, file) : undefined,
    ]);
    const text = found === undefined || isTooLong(found) ? undefined : found;
    fresh.set(path, {
      last: {
        by: orNull(last?.by),
        changedAt: orNull(last?.at),
        changedIn: orNull(last?.commit),
      },
      ...(file && {
        content: {
          text:
            text === undefined
              ? null
              : sealText(turn, repo.id, file.blob, text),
          heading: text === undefined ? null : headingOf(text),
        },
      }),
    });
  });
  return fresh;
}

/** Brings the copy of one repo up to date. Returns the files that aren't as they were. */
async function readRepo(
  client: GithubClient,
  turn: Turn,
  repo: SeenRepo,
  before: Folder | undefined,
  startedAt: number,
): Promise<string[]> {
  const { folder } = turn;
  const now = await findFolder(client, repo.name, folder);
  if (!now && before?.commit) {
    throw new ToolError("upstream", `GitHub doesn't show ${repo.name}.`);
  }
  const isSettled =
    repo.pushedAt !== null && repo.pushedAt.getTime() < startedAt - SETTLED_MS;
  const upTo = {
    pushedAt: isSettled ? repo.pushedAt : null,
    commit: now?.commit ?? null,
    tree: now?.tree ?? null,
  };
  const isRead = before !== undefined && before.readAt !== null;
  if (!now || (isRead && before.tree === now.tree)) {
    ifOwn(await saveFolder(turn, repo.id, upTo));
    return [];
  }

  const { commit, tree } = now;
  const files = tree ? await listMarkdown(client, repo.name, folder, tree) : [];
  if (files.length > MOST_FILES) {
    throw new ToolError(
      "upstream",
      `${folder} has ${files.length} files, and only ${MOST_FILES} fit here.`,
    );
  }
  const found = differences(await listAbout(turn, repo.id), files);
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
  ifOwn(
    await saveFolder(turn, repo.id, upTo, (copies) =>
      merge(copies, files, freshOf, !isRead),
    ),
  );
  return [...fresh.keys(), ...found.moved.map(({ copy }) => copy.path)];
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
 * read keeps its copy, with a note about why, and the next look tries again.
 */
export async function look(
  shelf: Shelf,
  { isThorough = false, only }: LookOptions = {},
): Promise<Looked> {
  const startedAt = Date.now();
  // Before the connection is read. Disconnecting takes that away first, and
  // then the turn. So a look never makes a copy again after that.
  const isPartial = only !== undefined;
  const turn = await takeTurn(shelf, {
    afterSeconds: isThorough || isPartial ? 0 : SECONDS_BETWEEN,
    isPartial,
  });
  if (!turn) return NOTHING;
  const client = await connectFor(turn);
  const changed: FilePlace[] = [];
  let closed: readonly number[] = [];
  let hasNews = false;
  try {
    const repos = await listAllRepos(client);
    const noted = ifOwn(await noteRepos(turn, repos));
    const archived = repos.filter(({ isArchived }) => isArchived);
    closed = [...noted.gone, ...archived.map(({ id }) => id)];
    hasNews = noted.gone.some((id) => !noted.before.get(id)?.goneSince);
    const behind = repos
      .filter((repo) => {
        if (isPartial) return repo.id === only;
        const before = noted.before.get(repo.id);
        return isBehind(repo, before) || (isThorough && before?.tree);
      })
      .toSorted((one, other) => Number(other.pushedAt) - Number(one.pushedAt));

    let isOver = false;
    await eachOf(behind, REPOS_AT_ONCE, async (repo) => {
      if (isOver || Date.now() - startedAt > PATIENCE_MS) return;
      const before = noted.before.get(repo.id);
      try {
        const paths = await readRepo(client, turn, repo, before, startedAt);
        changed.push(...paths.map((path) => ({ repoId: repo.id, path })));
        hasNews ||= paths.length > 0 || !!before?.problem;
      } catch (error) {
        if (error instanceof Overtaken) throw error;
        const isKnown = error instanceof ToolError;
        if (!isKnown) console.error(`A look at a repo: ${traceOf(error)}`);
        // Asking on would only make it take longer.
        isOver ||= isKnown && error.code === "rate_limited";
        const problem = isKnown ? error.message : "It couldn't be read.";
        ifOwn(await noteProblem(turn, repo.id, problem));
        hasNews ||= before?.problem !== problem;
      }
    });
  } catch (error) {
    if (!(error instanceof Overtaken)) throw error;
  }
  return { changed, closed, hasNews };
}
