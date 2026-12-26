import { ToolError, type ToolResult } from "@agent-tools/internal";
import { countUnapproved, type Folder } from "../db/repo-texts";
import { listReposOn } from "../db/repos-on";
import { attempt } from "../server/attempt";
import { type Listed, list, listRepos, type Mark, open, search } from "./read";
import { lookAtSpecs, specsOf } from "./specs";

/** How many places are shown in one spec. A word that's everywhere finds nothing. */
const MOST_FOUND = 10;

const WHERE_ON =
  "The owner switches repos on on the Connectors page, under GitHub.";

/** In which repo to look. Undefined for all of them. */
type InRepo = string | undefined;

/** When GitHub couldn't be asked, that's the answer: what isn't in the copy may still be there. */
const missing = (looked: ToolResult, otherwise: ToolError): ToolError =>
  looked.ok
    ? otherwise
    : new ToolError(looked.error.code, looked.error.message);

/** A look at GitHub, at most once a minute for everybody together. */
const lookForNew = (userId: string) =>
  attempt(() => lookAtSpecs(userId), "A look at GitHub");

/**
 * Brings the copy up to date first, at most once a minute for everybody
 * together. When that doesn't work there's still the copy, and `noteOn` says
 * that it may be old. No copy at all is never the same as no specs.
 */
async function lookFor(userId: string, name?: InRepo) {
  const looked = await lookForNew(userId);
  const all = await listRepos(specsOf(userId), "agent");
  if (all.length === 0) {
    const isNoneOn = (await listReposOn(userId))?.length === 0;
    if (isNoneOn && name === undefined) {
      throw new ToolError(
        "not_allowed",
        `No repo is switched on for Agent Tools, so there are no specs. ${WHERE_ON}`,
      );
    }
    const wait = "No repo has been read yet. Try again in a minute.";
    if (!isNoneOn) throw missing(looked, new ToolError("upstream", wait));
  }
  const repos = all.filter(
    (repo) =>
      repo.goneSince === null &&
      (name === undefined || repo.name.toLowerCase() === name.toLowerCase()),
  );
  if (name !== undefined && repos.length === 0) {
    const unknown = `${name} isn't switched on for Agent Tools, or its GitHub App can't see it. ${WHERE_ON}`;
    throw missing(looked, new ToolError("not_found", unknown));
  }
  return { looked, repos };
}

/**
 * The repo of this name that's on, and that our App sees right now, as GitHub
 * spells it, such as `acme/web`. For whoever is about to send workers there,
 * so one that's archived is none. GitHub is asked first, and the answer is a
 * clear no when it's off or there's no such repo. When GitHub couldn't be asked, nobody can say, and
 * the copy isn't enough to send workers by: that's an error too.
 */
export async function repoNamed(userId: string, name: string): Promise<string> {
  const { looked, repos } = await lookFor(userId, name);
  if (!looked.ok) throw new ToolError(looked.error.code, looked.error.message);
  const [repo, ...more] = repos.filter(({ isArchived }) => !isArchived);
  if (!repo || more.length > 0) {
    const none = `Agent Tools' GitHub App sees no repo ${name} that isn't archived.`;
    throw missing(looked, new ToolError("not_found", none));
  }
  return repo.name;
}

/** The same by the copy alone, without asking GitHub. Undefined when it has no such repo. */
export async function knownRepo(
  userId: string,
  name: string,
): Promise<string | undefined> {
  const repos = (await listRepos(specsOf(userId), "agent")).filter(
    (repo) =>
      repo.goneSince === null &&
      !repo.isArchived &&
      repo.name.toLowerCase() === name.toLowerCase(),
  );
  return repos.length === 1 ? repos[0]?.name : undefined;
}

/** What the copy of this repo doesn't have, or may not have. */
function gapIn({ name, problem, readAt, skippedAt }: Folder) {
  if (problem !== null) return `${name}: ${problem}`;
  if (readAt !== null && skippedAt === null) return undefined;
  return `There was no time to read ${name} yet. Try again in a minute.`;
}

/** Why an answer about these repos may be old, or have something missing. */
export function noteOn(
  repos: readonly Folder[],
  looked: ToolResult,
): string | undefined {
  const why = [
    ...(looked.ok ? [] : [looked.error.message]),
    ...repos.map(gapIn).filter((gap) => gap !== undefined),
  ];
  return why.length > 0
    ? `This may be out of date or incomplete. ${why.join(" ")}`
    : undefined;
}

/** One note of several, or none. */
const joined = (notes: readonly (string | undefined)[]) =>
  notes.filter((note) => note !== undefined).join(" ") || undefined;

/** What an agent gets to know about each spec. */
const about = (spec: Listed) => ({
  spec: spec.place,
  title: spec.title,
  repo: spec.repo.name,
  path: spec.path,
  status: spec.mark ?? "approved",
  changedAt: spec.changedAt?.toISOString(),
});

/**
 * How many the owner never approved. Neither what they're called nor where they
 * are: whoever can push picks both, and an agent would read them as a spec.
 */
async function newIn(
  userId: string,
  repos: readonly Folder[],
): Promise<string | undefined> {
  const ids = repos.map(({ repoId }) => repoId);
  const many = await countUnapproved(specsOf(userId), ids);
  if (many === 0) return undefined;
  return many === 1
    ? "1 spec is new in its repo, and the owner hasn't approved it yet."
    : `${many} specs are new in their repos, and the owner hasn't approved them yet.`;
}

/** The specs of these repos. */
function among(repos: readonly Folder[]) {
  const ids = new Set(repos.map(({ repoId }) => repoId));
  return ({ repoId }: Listed) => ids.has(repoId);
}

export async function listSpecs(
  userId: string,
  { repo, limit }: { repo?: InRepo; limit: number },
) {
  const { looked, repos } = await lookFor(userId, repo);
  const all = await list(specsOf(userId), "agent");
  const specs = all.filter(among(repos));
  return {
    specs: specs.slice(0, limit).map(about),
    hasMore: specs.length > limit,
    note: joined([await newIn(userId, repos), noteOn(repos, looked)]),
  };
}

/** Why the repo may have something else, for an agent that also has a checkout of it. */
const NOT_AS_APPROVED = {
  new: undefined,
  changed:
    "The repo has something else by now, and the owner hasn't approved that. Build by approvedText, also when your checkout has the other one.",
  deleted:
    "The file is gone from the repo, and the owner hasn't accepted that. Build by approvedText until they do.",
} as const satisfies Record<Mark, string | undefined>;

const NOT_SHOWN =
  "What the owner approved can't be read here: it's too long, it isn't text, or GitHub doesn't have it any more. Look for it in the history of the file in its repo.";

export async function getSpec(userId: string, place: string) {
  const { looked } = await lookFor(userId);
  const spec = await open(specsOf(userId), "agent", place);
  if (!spec) {
    const unknown =
      "There's no such spec, or the owner hasn't approved it. specs_list_specs says what each one is called.";
    throw missing(looked, new ToolError("not_found", unknown));
  }
  const { mark, repo, text } = spec;
  return {
    spec: { ...about(spec), approvedText: text },
    note: joined([
      mark && NOT_AS_APPROVED[mark],
      noteOn([repo], looked),
      text === undefined ? NOT_SHOWN : undefined,
    ]),
  };
}

/** What in a repo isn't as the owner approved it, for whoever sends an agent there. */
export interface NotAsApproved {
  /** Each spec that was changed or deleted there since, as `specs_get_spec` calls it. Whoever pushed the file picked its name, and it can have anything in it. */
  readonly changed: readonly string[];
  /** How many they never approved. What those are called stays out, as in `newIn`. */
  readonly unapproved: number;
  /** False when the repo couldn't be read just now, so there may be more. */
  readonly isSure: boolean;
}

/** A look that somebody else's took over ends without a word, and that one may have begun too early. So it's tried once more. */
const MOST_LOOKS = 2;

/** Looks into that repo at once, whoever looked before. `name` is as in `acme/web`. */
export async function notAsApproved(
  userId: string,
  name: string,
): Promise<NotAsApproved> {
  const shelf = specsOf(userId);
  const find = async () =>
    (await listRepos(shelf, "agent")).find(
      (repo) =>
        repo.goneSince === null &&
        repo.name.toLowerCase() === name.toLowerCase(),
    );
  // One that nobody has looked into yet has to be found first.
  let repo = (await find()) ?? (await lookForNew(userId).then(find));
  let isSure = false;
  for (let tries = 0; repo && !isSure && tries < MOST_LOOKS; tries++) {
    const { repoId: only, readAt } = repo;
    const what = "A look at a repo";
    const { ok } = await attempt(() => lookAtSpecs(userId, { only }), what);
    repo = await find();
    // Only a repo that was read has a new time here. A look can also end without that, and doesn't say so.
    isSure = ok && repo?.readAt?.getTime() !== readAt?.getTime();
  }
  if (!repo) return { changed: [], unapproved: 0, isSure: false };
  const specs = (await list(shelf, "agent")).filter(among([repo]));
  return {
    changed: specs.flatMap(({ mark, place }) => (mark ? [place] : [])),
    unapproved: await countUnapproved(shelf, [repo.repoId]),
    isSure,
  };
}

/** The specs that have all of these words, and where. */
export async function searchSpecs(
  userId: string,
  { query, repo, limit }: { query: string; repo?: InRepo; limit: number },
) {
  const { looked, repos } = await lookFor(userId, repo);
  const { hits } = await search(specsOf(userId), "agent", query);
  const isAmong = among(repos);
  const own = hits.filter(({ file }) => isAmong(file));
  return {
    specs: own.slice(0, limit).map(({ file, sections }) => ({
      ...about(file),
      found: sections
        .slice(0, MOST_FOUND)
        .map(({ heading, line }) => ({ heading: heading || undefined, line })),
      hasMoreFound: sections.length > MOST_FOUND,
    })),
    hasMore: own.length > limit,
    note: joined([await newIn(userId, repos), noteOn(repos, looked)]),
  };
}
