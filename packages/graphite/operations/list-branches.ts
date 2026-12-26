import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { git, gt } from "../client";

const stateSchema = z.record(
  z.string(),
  z.object({
    trunk: z.boolean(),
    needs_restack: z.boolean().default(false),
    parents: z.array(z.object({ ref: z.string() })).default([]),
  }),
);

function readState(stdout: string) {
  try {
    return stateSchema.parse(JSON.parse(stdout));
  } catch (cause) {
    const message = "Can't read `gt state`. This was written for gt 1.8.6.";
    throw new ToolError("upstream", message, { cause });
  }
}

/** Every branch Graphite tracks, from `gt state`, the one gt command that prints JSON. */
export async function listBranches() {
  const [{ stdout }, current] = await Promise.all([
    gt(["state"]),
    git(["branch", "--show-current"]),
  ]);
  const branches = Object.entries(readState(stdout)).map(
    ([name, { trunk, needs_restack, parents }]) => ({
      name,
      parent: parents[0]?.ref ?? null,
      isTrunk: trunk,
      needsRestack: needs_restack,
    }),
  );
  return { current: current || null, branches };
}

/** The branch asked for, or the one that's checked out. */
export function pickBranch(asked: string | undefined, current: string | null) {
  const name = asked ?? current;
  if (name) return name;
  throw new ToolError("invalid_input", "No branch is checked out. Name one.");
}

export function insertionPoint({
  current,
  branches,
}: Awaited<ReturnType<typeof listBranches>>) {
  const parent = pickBranch(undefined, current);
  const children = branches.filter((entry) => entry.parent === parent);
  const [child] = children;
  if (children.length !== 1 || !child) {
    throw new ToolError(
      "invalid_input",
      "The checked-out branch must have exactly one Graphite child to insert a branch.",
    );
  }
  return { parent, child: child.name };
}
