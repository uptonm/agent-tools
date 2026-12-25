import { ToolError, type ToolResult } from "@agent-tools/internal";
import type { Folder } from "../db/repo-texts";
import { attempt } from "../server/attempt";
import {
  type Listed,
  list,
  listRepos,
  type Opened,
  open,
  search,
} from "./read";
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
async function lookFor(userId: string, name?: InRepo) {
  const looked = await attempt(() => lookAtSpecs(userId), "A look at GitHub");
  const all = await listRepos(specsOf(userId));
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
  // Everybody picks the name on their own commits, so it's never more than that.
  authorInCommit: spec.by ?? undefined,
});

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
    note: noteOn(repos, looked),
  };
}

/** Under names that say which one the owner approved, so that nobody builds by the other one. */
function textsOf({ mark, text, approved }: Opened) {
  if (mark === "new") return { repoText: text };
  if (mark === "deleted") return { approvedText: approved };
  if (mark === undefined) return { approvedText: text };
  return { approvedText: approved, repoText: text };
}

const DELETED =
  "The file is gone from the repo, and the owner hasn't accepted that. Build by approvedText until they do.";

/** Why one of the texts is missing. */
const NOT_SHOWN = {
  approvedText:
    "What the owner approved can't be read here, because it's too long or isn't text. It's in the history of the file in its repo.",
  repoText:
    "What the repo has can't be read here, because it's too long or isn't text. Read the file in the repo.",
};

export async function getSpec(userId: string, place: string) {
  const { looked } = await lookFor(userId);
  const spec = await open(specsOf(userId), "agent", place);
  if (!spec) {
    const unknown =
      "There's no such spec. specs_list_specs says what each one is called.";
    throw missing(looked, new ToolError("not_found", unknown));
  }
  const texts = textsOf(spec);
  const notes = [
    spec.mark === "deleted" ? DELETED : undefined,
    noteOn([spec.repo], looked),
    ...(["approvedText", "repoText"] as const).map((name) =>
      name in texts && texts[name] === undefined ? NOT_SHOWN[name] : undefined,
    ),
  ];
  return { spec: { ...about(spec), ...texts }, note: joined(notes) };
}

/** For those that the search doesn't go through. */
function leftOut(many: number): string | undefined {
  if (many === 0) return undefined;
  const [was, it] =
    many === 1
      ? ["1 spec was deleted in its repo", "it"]
      : [`${many} specs were deleted in their repos`, "them"];
  return `${was}, and the owner hasn't accepted that. The search leaves ${it} out, and specs_list_specs shows ${it}.`;
}

/** The specs that have all of these words, and where. */
export async function searchSpecs(
  userId: string,
  { query, repo, limit }: { query: string; repo?: InRepo; limit: number },
) {
  const { looked, repos } = await lookFor(userId, repo);
  const { hits, deleted } = await search(specsOf(userId), "agent", query);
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
    note: joined([
      leftOut(deleted.filter(isAmong).length),
      noteOn(repos, looked),
    ]),
  };
}
