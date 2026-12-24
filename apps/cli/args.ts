import { type ParseArgsConfig, parseArgs } from "node:util";
import { type CatalogTool, ToolError } from "@agent-tools/internal";
import { readFileFlag } from "./files";

interface Flag {
  name: string;
  type: "string" | "number" | "integer" | "boolean" | "file";
}

/** Reads flags, reporting a wrong one as a ToolError. */
export function readFlags<
  Options extends NonNullable<ParseArgsConfig["options"]>,
>(argv: string[], options: Options) {
  try {
    return parseArgs({ args: argv, options }).values;
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new ToolError("invalid_input", message, { cause });
  }
}

/** For a tool that returns a file. The CLI acts on these itself. */
const FILE_FLAGS: Flag[] = [
  { name: "out", type: "string" },
  { name: "stdout", type: "boolean" },
];

export function flagsOf(tool: CatalogTool): Flag[] {
  const flags = Object.entries(tool.inputSchema.properties ?? {}).map(
    ([name, schema]): Flag => {
      const { type } = schema;
      if (schema.contentEncoding === "base64") return { name, type: "file" };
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
  return tool.returnsFile ? [...flags, ...FILE_FLAGS] : flags;
}

/** Turns flags into raw tool input. The tool itself validates the values. */
export async function parseFlags(
  tool: CatalogTool,
  argv: string[],
): Promise<Record<string, unknown>> {
  const flags = flagsOf(tool);
  const values: Record<string, unknown> = readFlags(
    argv,
    Object.fromEntries(
      flags.map(({ name, type }) => [
        name,
        { type: type === "boolean" ? "boolean" : "string" } as const,
      ]),
    ),
  );

  const input: Record<string, unknown> = {};
  for (const { name, type } of flags) {
    const value = values[name];
    if (value === undefined) continue;
    const isNumber = type === "number" || type === "integer";
    if (type === "file") input[name] = await readFileFlag(name, String(value));
    else input[name] = isNumber ? Number(value) : value;
  }
  return input;
}
