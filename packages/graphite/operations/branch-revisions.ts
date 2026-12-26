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
  if (
    (current && refs.get(current) !== head) ||
    (await git(["branch", "--show-current"])) !== (current ?? "")
  )
    changed();
  return head;
}

/** Finish the Graphite lookups before taking the final Git and file snapshot. */
export async function checkedPreview<Graph, Snapshot>(
  readGraph: () => Promise<Graph>,
  readSnapshot: (graph: Graph) => Promise<Snapshot>,
  show: (snapshot: Snapshot) => Promise<string>,
) {
  const graph = await readGraph();
  const plan = await readSnapshot(graph);
  const preview = await show(plan);
  const latest = await readGraph();
  if (
    !isDeepStrictEqual(graph, latest) ||
    !isDeepStrictEqual(plan, await readSnapshot(latest))
  )
    changed();
  return { plan, preview };
}

import { isDeepStrictEqual } from "node:util";
