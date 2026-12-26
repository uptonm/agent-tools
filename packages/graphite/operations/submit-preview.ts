import { ToolError } from "@agent-tools/internal";
import { git } from "../client";
import { listBranches, pickBranch } from "./list-branches";

/** Which refs gt submit can change, including the trunk its first PR targets. */
export async function submitPreview(
  asked: string | undefined,
  scope: "stack" | "downstack",
) {
  const { current, branches } = await listBranches();
  const branch = pickBranch(asked, current);
  const byName = new Map(branches.map((each) => [each.name, each]));
  const target = byName.get(branch);
  if (!target || target.isTrunk) {
    throw new ToolError(
      "invalid_input",
      "Name a tracked Graphite branch other than trunk.",
    );
  }

  const ancestors = new Set<string>();
  let ancestor = target;
  while (!ancestor.isTrunk) {
    const parent = ancestor.parent && byName.get(ancestor.parent);
    if (!parent || ancestors.has(ancestor.name)) {
      throw new ToolError(
        "upstream",
        "Graphite could not resolve this branch's stack to a trunk.",
      );
    }
    ancestors.add(ancestor.name);
    ancestor = parent;
  }

  const children = new Map<string, string[]>();
  for (const { name, parent } of branches) {
    if (scope === "downstack" || !parent) continue;
    const existing = children.get(parent) ?? [];
    existing.push(name);
    children.set(parent, existing);
  }
  const affected = new Set(ancestors);
  const pending = [...(children.get(branch) ?? [])];
  for (const name of pending) {
    if (affected.has(name)) {
      throw new ToolError(
        "upstream",
        "Graphite reported a cycle in this stack.",
      );
    }
    affected.add(name);
    pending.push(...(children.get(name) ?? []));
  }

  const refs = await git([
    "for-each-ref",
    "--format=%(refname:strip=2) %(objectname)",
    "refs/heads/",
  ]);
  const revisions = new Map(
    refs.split("\n").map((line) => {
      const [name = "", revision = ""] = line.split(" ");
      return [name, revision];
    }),
  );
  const at = (name: string) => {
    const revision = revisions.get(name);
    if (!revision)
      throw new ToolError(
        "upstream",
        "A branch in the Graphite stack no longer has a local revision.",
      );
    return `${name} @ ${revision}`;
  };
  const preview = [
    `Checked out: ${current ?? "(detached HEAD)"}`,
    `Submit ${scope} at: ${branch}`,
    `Trunk: ${at(ancestor.name)}`,
    "Branches to submit:",
    ...[...affected]
      .sort()
      .map((name) => `  ${at(name)} (parent: ${byName.get(name)?.parent})`),
  ].join("\n");
  return { branch, preview };
}
