import { ToolError, type ToolResult } from "@agent-tools/internal";
import { countUnapproved, type Folder } from "../db/repo-texts";
import { attempt } from "../server/attempt";
import { type Listed, list, listRepos, type Mark, open, search } from "./read";
import { lookAtSpecs, specsOf } from "./specs";

/** How many places are shown in one spec. A word that's everywhere finds nothing. */
const MOST_FOUND = 10;

/** In which repo to look. Undefined for all of them. */
type InRepo = string | undefined;

/** When GitHub couldn't be asked, that's the answer: what isn't in the copy may still be there. */
const missing = (looked: ToolResult, otherwise: ToolError): ToolError =>
  looked.ok
    ? otherwise
    : new ToolError(looked.error.code, looked.error.message);

/**
 * Brings the copy up to date first, at most once a minute for everybody
 * together. When that doesn't work there's still the copy, and `noteOn` says
 * that it may be old. No copy at all is never the same as no specs.
 */
export async function lookFor(userId: string, name?: InRepo) {
  const looked = await attempt(() => lookAtSpecs(userId), "A look at GitHub");
  const all = await listRepos(specsOf(userId), "agent");
  if (all.length === 0) {
    const wait = "No repo has been read yet. Try again in a minute.";
    throw missing(looked, new ToolError("upstream", wait));
  }
  const repos = all.filter(
    (repo) =>
      repo.goneSince === null &&
      (name === undefined || repo.name.toLowerCase() === name.toLowerCase()),
  );
  if (name !== undefined && repos.length === 0) {
    const unknown = `Agent Tools' GitHub App sees no repo ${name}.`;
    throw missing(looked, new ToolError("not_found", unknown));
  }
  return { looked, repos };
}

/** What the copy of this repo doesn't have, or may not have. */
function gapIn({ name, problem, readAt, skippedAt }: Folder) {
  if (problem !== null) return `${name}: ${problem}`;
  if (readAt !== null && skippedAt === null) return undefined;
  return `There was no time to read ${name} yet. Try again in a minute.`;
}

/** Why an answer about these repos may be old, or have something missing. */
function noteOn(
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

export const NO_SUCH_SPEC =
  "There's no such spec, or the owner hasn't approved it. specs_list_specs says what each one is called.";

export async function getSpec(userId: string, place: string) {
  const { looked } = await lookFor(userId);
  const spec = await open(specsOf(userId), "agent", place);
  if (!spec) {
    throw missing(looked, new ToolError("not_found", NO_SUCH_SPEC));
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
