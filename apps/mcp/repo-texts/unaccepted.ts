import { waitUntil } from "@vercel/functions";
import { attempt } from "../server/attempt";
import { noteOn } from "./for-agents";
import { settleSoon } from "./leftovers";
import { openTexts } from "./opened";
import { type Listed, list, listRepos, type Opened, open } from "./read";
import { lookOnly, specsOf } from "./specs";

/**
 * The specs that wait for the owner to accept what's in their repo. This has
 * words that nobody approved, as the owner's own page does. So it's only for
 * the tools of Approvals: with those, the owner lets an agent read them.
 */

const waits = ({ mark, repo }: Listed) =>
  mark !== undefined && repo.goneSince === null;

/** Asks GitHub what's new, at most once a minute. It changes nothing of what waits in Approvals: `clock` does that later. */
const lookForNew = (userId: string) =>
  attempt(async () => {
    if (await lookOnly(userId)) waitUntil(settleSoon());
  }, "A look at GitHub");

/** All of them, the latest change first. The note says why some may be missing. */
export async function listUnaccepted(
  userId: string,
): Promise<{ specs: Listed[]; note: string | undefined }> {
  const looked = await lookForNew(userId);
  const shelf = specsOf(userId);
  const [specs, repos] = await Promise.all([
    list(shelf, "owner"),
    listRepos(shelf, "agent"),
  ]);
  const there = repos.filter(({ goneSince }) => goneSince === null);
  return { specs: specs.filter(waits), note: noteOn(there, looked) };
}

/** What each of them says in the repo, and what the owner approved last. Undefined for what can't be shown. */
export async function readUnaccepted(
  userId: string,
  specs: readonly Listed[],
): Promise<Map<Listed, Pick<Opened, "text" | "approved">>> {
  const shelf = specsOf(userId);
  const [texts, approved] = await Promise.all([
    openTexts(shelf, specs, "repo"),
    openTexts(
      shelf,
      specs.map((spec) => ({ ...spec, blob: spec.approvedBlob, spec })),
      "approved",
    ),
  ]);
  const before = new Map([...approved].map(([{ spec }, text]) => [spec, text]));
  return new Map(
    specs.map((spec) => [
      spec,
      { text: texts.get(spec), approved: before.get(spec) },
    ]),
  );
}

/** One of them, with what's in the repo and what the owner approved last. */
export async function openUnaccepted(
  userId: string,
  place: string,
): Promise<Opened | undefined> {
  await lookForNew(userId);
  const spec = await open(specsOf(userId), "owner", place);
  return spec && waits(spec) ? spec : undefined;
}

/** Before an answer, check that the version is still in the repo. */
export async function refreshUnaccepted(
  userId: string,
  repoId: number,
): Promise<void> {
  if (await lookOnly(userId, { only: repoId, mustRead: true }))
    waitUntil(settleSoon());
}
