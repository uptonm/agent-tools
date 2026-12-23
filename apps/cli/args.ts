import { parseArgs } from "node:util";
import { type Tool, ToolError } from "@agent-tools/internal";

interface Flag {
  name: string;
  type: "string" | "number" | "integer" | "boolean";
}

export function flagsOf(tool: Tool): Flag[] {
  return Object.entries(tool.inputSchema.properties ?? {}).map(
    ([name, schema]) => {
      const type = typeof schema === "object" ? schema.type : undefined;
      switch (type) {
        case "string":
        case "number":
        case "integer":
        case "boolean":
          return { name, type };
        default:
          throw new Error(`${tool.name}: --${name} cannot be a flag yet.`);
      }
    },
  );
}

/** Turns flags into raw tool input. The tool itself validates the values. */
export function parseFlags(
  tool: Tool,
  argv: string[],
): Record<string, unknown> {
  const flags = flagsOf(tool);
  let values: Record<string, unknown>;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: Object.fromEntries(
        flags.map(({ name, type }) => [
          name,
          { type: type === "boolean" ? "boolean" : "string" } as const,
        ]),
      ),
    }));
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new ToolError("invalid_input", message, { cause });
  }

  const input: Record<string, unknown> = {};
  for (const { name, type } of flags) {
    const value = values[name];
    if (value === undefined) continue;
    const isNumber = type === "number" || type === "integer";
    input[name] = isNumber ? Number(value) : value;
  }
  return input;
}
