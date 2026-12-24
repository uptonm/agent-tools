import { type PartId, partsOf, ToolError } from "@agent-tools/internal";
import type { Needs } from "../db/work";
import { toolboxes } from "../toolboxes";
import { HOW_TO_WRITE_NEEDS } from "./needs-format";

// What a task needs, as an agent writes it and as anybody reads it. Whether
// an agent has it is in `could-take.ts`.

const parts = () => toolboxes.flatMap((toolbox) => partsOf(toolbox));

const labelOf = (part: PartId) =>
  parts().find(({ id }) => id === part)?.label ?? part;

/** "writes in GitHub, reads in Vercel". Undefined for a task that needs nothing. */
export function needsInWords({ columns, tools }: Needs): string | undefined {
  const words = [
    ...columns.map(({ part, column }) => `${column} in ${labelOf(part)}`),
    ...tools.map((name) => `the tool ${name}`),
  ];
  return words.length > 0 ? words.join(", ") : undefined;
}

/**
 * Reads needs as an agent wrote them. Refuses what this version doesn't know,
 * because a task that needs it could never be taken.
 */
export function readNeeds(text: string): Needs {
  const all = parts();
  const columns: Needs["columns"][number][] = [];
  const tools: string[] = [];
  const unknown: string[] = [];
  for (const item of text.split(",").map((each) => each.trim())) {
    if (item === "") continue;
    const [, column, name] = item.match(/^(reads|writes):(.+)$/) ?? [];
    const part = all.find(({ id }) => id === name);
    if (column !== undefined) {
      if (part) columns.push({ part: part.id, column: column as "reads" });
      else unknown.push(item);
    } else if (
      all.some((each) => each.tools.some((tool) => tool.name === item))
    ) {
      tools.push(item);
    } else {
      unknown.push(item);
    }
  }
  if (unknown.length > 0) {
    throw new ToolError(
      "invalid_input",
      `There's no ${unknown.join(", ")}. ${HOW_TO_WRITE_NEEDS} The names are those of find_tools and of the tools themselves.`,
    );
  }
  return { columns, tools: [...new Set(tools)] };
}
