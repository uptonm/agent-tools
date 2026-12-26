import { readFile } from "node:fs/promises";
import { type ParseArgsConfig, parseArgs } from "node:util";
import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { waitForApproval } from "./approval";
import { printToolOutput, readFileFlag, readPiped } from "./files";
import { commandHelp } from "./help";
import { callTool, findTools } from "./hosted-app";
import { agentMachineTool, callAgentMachineTool } from "./machine-tools";
import { askPerson } from "./question";
import { readLogin, signedOut } from "./saved-login";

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
  const { positionals } = argsOf(argv, {});
  const query = positionals.join(" ").trim();
  if (!query)
    throw new ToolError("invalid_input", commandHelp("find-tools") ?? "");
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

/**
 * `--file cover=picture.jpg` puts that file into the input `cover`. Only the
 * command line names a file: what's in the JSON can be somebody else's words,
 * and a path in there would send them a file from here.
 */
async function withFiles(
  input: Record<string, unknown>,
  files: readonly string[],
) {
  for (const given of files) {
    const [, name, path] = /^([^=]+)=(.+)$/s.exec(given) ?? [];
    if (!name || !path) {
      throw new ToolError(
        "invalid_input",
        "--file needs an input and a path, such as --file body=picture.jpg.",
      );
    }
    if (Object.hasOwn(input, name)) {
      throw new ToolError(
        "invalid_input",
        `${name} is in --input and in --file. Leave one out.`,
      );
    }
    input[name] = await readFileFlag("file", path);
  }
  return input;
}

export async function callFromSearch(argv: string[]): Promise<void> {
  const {
    positionals: [name, ...extra],
    values,
  } = argsOf(argv, {
    input: { type: "string" },
    file: { type: "string", multiple: true },
    out: { type: "string" },
    stdout: { type: "boolean" },
  });
  if (!name || extra.length > 0 || values.input === undefined) {
    throw new ToolError("invalid_input", commandHelp("call-tool") ?? "");
  }
  const saved = await loginForTools();
  const input = await withFiles(
    await readInput(values.input),
    values.file ?? [],
  );
  const local = agentMachineTool(name);
  if (local) {
    const output = await callAgentMachineTool(saved, local, input);
    return printToolOutput(local.returnsFile, output, values);
  }
  const { output, returnsFile } = await callTool(
    saved,
    "call_tool",
    { name, input },
    askPerson,
    (request, run) =>
      waitForApproval(saved, request, undefined, undefined, run),
  );
  await printToolOutput(returnsFile, output, values);
}
