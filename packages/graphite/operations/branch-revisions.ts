import { ToolError } from "@agent-tools/internal";
import { git } from "../client";

export async function branchRevisions() {
  const refs = await git([
    "for-each-ref",
    "--format=%(refname:strip=2) %(objectname)",
    "refs/heads/",
  ]);
  return new Map(
    refs
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [name = "", revision = ""] = line.split(" ");
        return [name, revision];
      }),
  );
}

export function branchAt(revisions: ReadonlyMap<string, string>, name: string) {
  const revision = revisions.get(name);
  if (!revision)
    throw new ToolError("upstream", "A selected branch has no local revision.");
  return `${name} @ ${revision}`;
}

function changed(): never {
  throw new ToolError(
    "not_allowed",
    "The Graphite checkout or revisions changed while reading the preview.",
  );
}

export async function checkoutRevision(
  current: string | null,
  refs: ReadonlyMap<string, string>,
) {
  const head = await git(["rev-parse", "--verify", "HEAD"]);
  if (current && refs.get(current) !== head) changed();
  return head;
}

/** Check the Git state again after PR lookups and working-copy inspection. */
export async function verifyRevisions(
  current: string | null,
  head: string,
  refs: ReadonlyMap<string, string>,
  names: ReadonlySet<string>,
  all = false,
) {
  const latest = await branchRevisions();
  const [checkedOut, now] = await Promise.all([
    git(["branch", "--show-current"]),
    git(["rev-parse", "--verify", "HEAD"]),
  ]);
  if (
    checkedOut !== (current ?? "") ||
    now !== head ||
    (current !== null && latest.get(current) !== head) ||
    (all && latest.size !== refs.size) ||
    [...names].some((name) => refs.get(name) !== latest.get(name))
  )
    changed();
}
