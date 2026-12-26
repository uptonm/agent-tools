import { ToolError } from "@agent-tools/internal";
import { type listBranches, pickBranch } from "./list-branches";

type Stack = Awaited<ReturnType<typeof listBranches>>;

export function navigationPath(
  { current, branches }: Stack,
  direction: "up" | "down",
  steps: number,
  toward?: string,
) {
  const start = pickBranch(undefined, current);
  const byName = new Map(branches.map((each) => [each.name, each]));
  const path = [start];
  const visited = new Set(path);
  const towardPath = new Set<string>();
  for (let name = toward; name; name = byName.get(name)?.parent ?? undefined) {
    if (towardPath.has(name))
      throw new ToolError(
        "upstream",
        "Graphite reported a cycle in this stack.",
      );
    towardPath.add(name);
  }
  let here = start;
  for (let step = 0; step < steps; step++) {
    const branch = byName.get(here);
    if (!branch)
      throw new ToolError(
        "invalid_input",
        "Navigation requires a tracked branch.",
      );
    let next: string | null | undefined;
    if (direction === "up") {
      const children = branches.filter(({ parent }) => parent === here);
      const child =
        children.length <= 1
          ? children[0]
          : children.find(({ name }) => towardPath.has(name));
      if (!child && children.length)
        throw new ToolError(
          "invalid_input",
          "More than one branch is upstack. Specify a branch to navigate toward.",
        );
      next = child?.name;
    } else {
      next = branch.parent;
      // Bottom stops at the closest branch above trunk.
      if (steps === Infinity && next && byName.get(next)?.isTrunk) break;
    }
    if (!next) break;
    if (visited.has(next))
      throw new ToolError(
        "upstream",
        "Graphite reported a cycle in this stack.",
      );
    visited.add(next);
    path.push(next);
    here = next;
  }
  return path;
}
