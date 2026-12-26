import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { git } from "../client";
import {
  branchAt,
  branchRevisions,
  checkedPreview,
  checkoutRevision,
} from "./branch-revisions";
import { pullRequestLine } from "./get-branch";
import { listBranches, pickBranch } from "./list-branches";
import {
  destinationLines,
  repositoryConfig,
  repositoryDestination,
  repositoryIdentity,
} from "./repository-destination";
import { workingCopy } from "./working-copy";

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

async function remoteTrunk(
  localTrunk: string,
  asked: string | undefined,
  config: Record<string, unknown>,
) {
  let target = asked;
  if (!target) {
    // Graphite 1.8 stores each local trunk's remote base in the common Git dir.
    const { trunks } = repoConfig.parse(config);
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

async function readSubmitPlan(
  asked: string | undefined,
  scope: "stack" | "downstack",
) {
  const identity = await repositoryIdentity();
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
  const trunk = ancestor.name;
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

  return {
    current,
    branch,
    identity,
    trunk,
    affected: [...affected].sort().map((name) => ({
      name,
      parent: byName.get(name)?.parent,
    })),
  };
}

/** Which refs gt submit can change, including the trunk its first PR targets. */
export async function submitPreview(
  asked: string | undefined,
  scope: "stack" | "downstack",
  targetTrunk: string | undefined,
) {
  const { plan, preview } = await checkedPreview(
    () => readSubmitPlan(asked, scope),
    async ({ current, branch, trunk, identity, affected }) => {
      const withPullRequests = [];
      for (const entry of affected) {
        withPullRequests.push({
          ...entry,
          pullRequest: await pullRequestLine(entry.name),
        });
      }
      const files = await workingCopy();
      const config = await repositoryConfig();
      const remoteTarget = await remoteTrunk(trunk, targetTrunk, config);
      const destination = await repositoryDestination(identity, config);
      const revisions = await branchRevisions();
      const head = await checkoutRevision(current, revisions);
      return {
        current,
        head,
        branch,
        trunk: branchAt(revisions, trunk),
        remoteTarget,
        destination,
        affected: withPullRequests.map((entry) => ({
          ...entry,
          revision: branchAt(revisions, entry.name),
        })),
        files,
      };
    },
    ({
      current,
      head,
      branch,
      trunk,
      remoteTarget,
      destination,
      affected,
      files,
    }) => {
      const lines = [
        `Checked out: ${current ?? "(detached HEAD)"} @ ${head}`,
        `Submit ${scope} at: ${branch}`,
        `Trunk: ${trunk}`,
        `Remote target trunk: ${remoteTarget}`,
        ...destinationLines(destination),
        "Branches to submit:",
      ];
      for (const { revision, parent, pullRequest } of affected) {
        lines.push(`  ${revision} (parent: ${parent})`, `    ${pullRequest}`);
      }
      lines.push(...files);
      return lines.join("\n");
    },
  );
  return { branch: plan.branch, targetTrunk: plan.remoteTarget, preview };
}
