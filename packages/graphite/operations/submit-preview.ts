import { readFile } from "node:fs/promises";
import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { git, repoConfigPath } from "../client";
import { branchAt, branchRevisions } from "./branch-revisions";
import { pullRequestLine } from "./get-branch";
import { listBranches, pickBranch } from "./list-branches";

const repoConfig = z.object({
  trunks: z
    .array(
      z.object({
        name: z.string(),
        targetTrunk: z.string().min(1).optional(),
      }),
    )
    .optional(),
});

async function remoteTrunk(localTrunk: string, asked: string | undefined) {
  let target = asked;
  if (!target) {
    // Graphite 1.8 stores each local trunk's remote base in the common Git dir.
    const { trunks } = repoConfig.parse(
      JSON.parse(await readFile(await repoConfigPath(), "utf8")),
    );
    const matches = trunks?.filter(({ name }) => name === localTrunk) ?? [];
    if (matches.length > 1)
      throw new ToolError(
        "invalid_input",
        "Graphite has more than one setting for this local trunk.",
      );
    target = matches[0]?.targetTrunk ?? localTrunk;
  }
  await git(["check-ref-format", `refs/heads/${target}`]);
  return target;
}

async function stackToSubmit(asked?: string) {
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
  return { current, branches, branch, byName, ancestors, trunk: ancestor.name };
}

/** Freeze the same defaults for a standalone submit, which has no approval wait. */
export async function currentSubmitTarget() {
  const { branch, trunk } = await stackToSubmit();
  return { branch, targetTrunk: await remoteTrunk(trunk, undefined) };
}

/** Which refs gt submit can change, including the trunk its first PR targets. */
export async function submitPreview(
  asked: string | undefined,
  scope: "stack" | "downstack",
  targetTrunk: string | undefined,
) {
  const { current, branches, branch, byName, ancestors, trunk } =
    await stackToSubmit(asked);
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

  const revisions = await branchRevisions();
  const remoteTarget = await remoteTrunk(trunk, targetTrunk);
  const lines = [
    `Checked out: ${current ?? "(detached HEAD)"}`,
    `Submit ${scope} at: ${branch}`,
    `Trunk: ${branchAt(revisions, trunk)}`,
    `Remote target trunk: ${remoteTarget}`,
    "Branches to submit:",
  ];
  for (const name of [...affected].sort()) {
    lines.push(
      `  ${branchAt(revisions, name)} (parent: ${byName.get(name)?.parent})`,
    );
    lines.push(`    ${await pullRequestLine(name)}`);
  }
  return { branch, targetTrunk: remoteTarget, preview: lines.join("\n") };
}
