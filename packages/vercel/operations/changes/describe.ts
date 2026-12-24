import type { z } from "zod";
import { commitOf, type metaSchema } from "../commit";

/** How a change reads in a refusal, for the person who has to say yes to it. */

/** More of a list than this doesn't help anyone decide. */
const MAX_NAMES = 10;

/** `a, b and 3 more`. Empty for none. */
export function listed(names: readonly string[]): string {
  const rest = names.length - MAX_NAMES;
  const shown = names.slice(0, MAX_NAMES).join(", ");
  return rest > 0 ? `${shown} and ${rest} more` : shown;
}

interface Described {
  id: string;
  createdAt: string | null;
  meta?: z.output<typeof metaSchema>;
}

/** Its ID, commit and age: enough to recognize it. */
export function describeDeployment({ id, createdAt, meta }: Described): string {
  const commit = commitOf(meta);
  const [title] = commit?.message?.split("\n") ?? [];
  return [
    id,
    commit &&
      [
        `from commit ${commit.sha}`,
        title && `"${title}"`,
        commit.ref && `on ${commit.ref}`,
      ]
        .filter(Boolean)
        .join(" "),
    createdAt && `made ${createdAt}`,
  ]
    .filter(Boolean)
    .join(", ");
}

export const lines = (...parts: (string | false | undefined)[]) =>
  parts.filter(Boolean).join("\n");
