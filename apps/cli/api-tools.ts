import { readFile } from "node:fs/promises";
import { type ParseArgsConfig, parseArgs } from "node:util";
import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { waitForApproval } from "./approval";
import { printToolOutput, readFileFlag, readPiped } from "./files";
import { commandHelp } from "./help";
import { callTool, findTools } from "./hosted-app";
import { askPerson } from "./question";
import { readLogin, type SavedLogin, signedOut } from "./saved-login";

const SIGN_IN =
  "Use an agent's own sign-in or a machine sign-in that counts as Unnamed.";

function argsOf<Options extends NonNullable<ParseArgsConfig["options"]>>(
  argv: string[],
  options: Options,
) {
  try {
    return parseArgs({ args: argv, options, allowPositionals: true });
  } catch (cause) {
    throw new ToolError("invalid_input", (cause as Error).message, { cause });
  }
}

async function loginForTools() {
  const saved = await readLogin();
  if (!saved) throw new ToolError("signed_out", signedOut());
  return saved;
}

export async function findFromCli(argv: string[]): Promise<void> {
  const help = commandHelp("find-tools");
  if (argv.includes("--help")) {
    console.log(
      `${help}\n\n${SIGN_IN}\nSearch with a description, a service, or an exact tool name.`,
    );
    return;
  }
  const { positionals } = argsOf(argv, {});
  const query = positionals.join(" ").trim();
  if (!query) throw new ToolError("invalid_input", help ?? "");
  await printToolOutput(false, await findTools(await loginForTools(), query));
}

const inputObject = z.record(z.string(), z.unknown());

async function readInput(value: string) {
  const text =
    value === "-"
      ? await readPiped()
      : value.startsWith("@")
        ? await readFile(value.slice(1), "utf8").catch((cause) => {
            throw new ToolError(
              "invalid_input",
              `--input: can't read ${value.slice(1)}.`,
              { cause },
            );
          })
        : value;
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    throw new ToolError("invalid_input", "--input needs valid JSON.");
  }
  const parsed = inputObject.safeParse(input);
  if (!parsed.success)
    throw new ToolError("invalid_input", "--input needs a JSON object.");
  return parsed.data;
}

/** Read local files only for fields this tool declares as file inputs. */
async function withInputFiles(
  saved: SavedLogin,
  name: string,
  input: Record<string, unknown>,
) {
  const files = Object.entries(input).filter(
    (entry): entry is [string, string] =>
      typeof entry[1] === "string" && entry[1].startsWith("@"),
  );
  if (files.length === 0) return input;
  const found = await findTools(saved, name).catch((error) => {
    if (
      error instanceof ToolError &&
      ["not_found", "not_allowed"].includes(error.code)
    )
      return undefined;
    throw error;
  });
  const properties = found?.tools.find((tool) => tool.name === name)
    ?.inputSchema.properties;
  for (const [field, value] of files) {
    if (properties?.[field]?.contentEncoding === "base64") {
      input[field] = await readFileFlag(field, value.slice(1));
    }
  }
  return input;
}

export async function callFromSearch(argv: string[]): Promise<void> {
  const help = commandHelp("call-tool");
  if (argv.includes("--help")) {
    console.log(
      [
        help,
        SIGN_IN,
        "Give --input a JSON object, @file to read a JSON file, or - to read stdin.",
        'For a file input marked base64, use "@path" in the JSON to send a local file.',
        "A returned file is saved in the current folder unless you use --out or --stdout.",
        "If the owner has to approve the call, use agent-tools answer <request> to check again later.",
      ].join("\n\n"),
    );
    return;
  }
  const {
    positionals: [name, ...extra],
    values,
  } = argsOf(argv, {
    input: { type: "string" },
    out: { type: "string" },
    stdout: { type: "boolean" },
  });
  if (!name || extra.length > 0 || values.input === undefined) {
    throw new ToolError("invalid_input", help ?? "");
  }
  const saved = await loginForTools();
  const input = await withInputFiles(
    saved,
    name,
    await readInput(values.input),
  );
  const { output, returnsFile } = await callTool(
    saved,
    "call_tool",
    { name, input },
    askPerson,
    (request) => waitForApproval(saved, request),
  );
  await printToolOutput(returnsFile, output, values);
}
