import { git } from "../client";
import { listBranches, pickBranch } from "./list-branches";

export async function checkBranch(asked?: string) {
  const [{ current, branches }, changes] = await Promise.all([
    listBranches(),
    git(["status", "--porcelain"]),
  ]);
  const name = pickBranch(asked, current);
  const branch = branches.find((each) => each.name === name);
  const problems = [
    !branch && `Graphite doesn't track ${name}.`,
    branch && !branch.isTrunk && !branch.parent && `${name} has no parent.`,
    branch?.needsRestack && `${name} needs a restack.`,
    changes && `Files with uncommitted changes: ${changes.split("\n").length}.`,
  ].filter((problem) => typeof problem === "string" && problem !== "");
  return { name, ready: problems.length === 0, problems };
}
