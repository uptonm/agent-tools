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
