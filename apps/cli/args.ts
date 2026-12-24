import { type ParseArgsConfig, parseArgs } from "node:util";
import { type CatalogTool, ToolError } from "@agent-tools/internal";
import { readFileFlag } from "./files";

export interface Flag {
  /** The tool's input: `targetDate`. */
  name: string;
  /** What to type for it: `target-date`. */
  flag: string;
  type: "string" | "number" | "integer" | "boolean" | "file";
  required: boolean;
  description?: string | undefined;
  /** The only values it takes, if it's that kind. */
  choices?: string[];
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
  {
    name: "out",
    flag: "out",
    type: "string",
    required: false,
    description: "Where to save the file. It replaces one that is there.",
  },
  {
    name: "stdout",
    flag: "stdout",
    type: "boolean",
    required: false,
    description: "Print the file instead of saving it.",
  },
];

const toFlag = (name: string) =>
  name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

function typeOf(tool: CatalogTool, name: string): Flag["type"] {
  const schema = tool.inputSchema.properties?.[name];
  if (schema?.contentEncoding === "base64") return "file";
  switch (schema?.type) {
    case "string":
    case "number":
    case "integer":
    case "boolean":
      return schema.type;
    default:
      throw new Error(`${tool.name}: --${name} cannot be a flag yet.`);
  }
}

export function flagsOf(tool: CatalogTool): Flag[] {
  const { properties = {}, required = [] } = tool.inputSchema;
  const flags = Object.entries(properties).map(([name, schema]) => ({
    name,
    flag: toFlag(name),
    type: typeOf(tool, name),
    required: required.includes(name),
    description: schema.description,
    choices: schema.enum?.map(String),
  }));
  return tool.returnsFile ? [...flags, ...FILE_FLAGS] : flags;
}

/** How to write a flag, for the help: `[--limit <integer>]`. */
export function usageOf({ flag, type, required, choices }: Flag): string {
  const value = type === "boolean" ? "" : ` <${choices?.join("|") ?? type}>`;
  return required ? `--${flag}${value}` : `[--${flag}${value}]`;
}

/** The tool refuses what isn't a number, but it can't tell a blank one from 0. */
function readNumber(flag: string, value: string): number {
  if (value.trim()) return Number(value);
  throw new ToolError("invalid_input", `--${flag} needs a number.`);
}

/**
 * Turns flags into raw tool input. The tool itself validates the values. A
 * lone `-` stands for what's piped in, for text that shouldn't end up in the
 * shell's history.
 */
export async function parseFlags(
  tool: CatalogTool,
  argv: string[],
  readPiped: () => Promise<string>,
): Promise<Record<string, unknown>> {
  const flags = flagsOf(tool);
  const values: Record<string, unknown> = readFlags(
    argv,
    Object.fromEntries(
      flags.map(({ flag, type }) => [
        flag,
        { type: type === "boolean" ? "boolean" : "string" } as const,
      ]),
    ),
  );
  if (Object.values(values).filter((value) => value === "-").length > 1) {
    throw new ToolError("invalid_input", "Only one flag can be -.");
  }

  const input: Record<string, unknown> = {};
  for (const { name, flag, type } of flags) {
    const value = values[flag];
    if (value === undefined) continue;
    const isNumber = type === "number" || type === "integer";
    if (type === "file") input[name] = await readFileFlag(flag, String(value));
    else if (isNumber) input[name] = readNumber(flag, String(value));
    else input[name] = value === "-" ? await readPiped() : value;
  }
  return input;
}
