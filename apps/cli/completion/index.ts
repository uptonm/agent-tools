import { ToolError } from "@agent-tools/internal";
import { type Flag, flagsOf, readFlags } from "../args";
import { COMMANDS, commandOf } from "../help";
import {
  FLAGS,
  NAMES as HOME_CONNECTION,
  isCommand,
  textOf,
} from "../home-connection/help";
import { machineCatalog } from "../machine-tools";
import { recentCatalog } from "../saved-catalog";
import { SCRIPTS, type Shell } from "./scripts";

/** What to add, and what it does. */
type Choice = [text: string, description: string];

const SHELLS = Object.keys(SCRIPTS);
const isShell = (name: string | undefined): name is Shell =>
  SHELLS.includes(name ?? "");

/** `agent-tools completion <shell>`: a script for that shell to load. */
export function completion([shell, ...rest]: string[]): void {
  readFlags(rest, {});
  if (!isShell(shell)) {
    throw new ToolError(
      "invalid_input",
      `Say for which shell: agent-tools completion <${SHELLS.join("|")}>`,
    );
  }
  process.stdout.write(SCRIPTS[shell]);
}

/** What a flag's value can be. "file" leaves it to the shell. */
type Values = readonly string[] | "file" | "anything" | "none";

function valuesOf({ flag, type, choices }: Flag): Values {
  if (type === "boolean") return "none";
  if (type === "file" || flag === "out") return "file";
  return choices ?? "anything";
}

/** Choices for a word that comes after `typed`, given a tool's or command's flags. */
function afterFlags(
  typed: string[],
  flags: { flag: string; description: string; values: Values }[],
): Choice[] | "file" {
  const last = flags.find(({ flag }) => `--${flag}` === typed.at(-1));
  if (last?.values === "file") return "file";
  if (last?.values === "anything") return [];
  if (last && last.values !== "none") {
    return last.values.map((value) => [value, ""]);
  }
  return flags
    .filter(({ flag }) => !typed.includes(`--${flag}`))
    .map(({ flag, description }) => [`--${flag}`, description]);
}

async function choicesAfter(typed: string[]): Promise<Choice[] | "file"> {
  const [first, action, ...rest] = typed;
  if (first === "completion") {
    return action ? [] : SHELLS.map((shell) => [shell, ""]);
  }
  if (first === "home-connection") {
    if (!action) return HOME_CONNECTION.map((name) => [name, textOf(name)]);
    if (!isCommand(action)) return [];
    const flags = FLAGS[action].map((flag) => ({
      ...{ flag, description: "", values: "none" as const },
    }));
    return afterFlags(rest, flags);
  }
  const command = COMMANDS.find(({ name }) => name === first);
  if (command) {
    const flags = (command.flags ?? []).map((flag) => ({
      flag,
      description: "",
      values:
        flag === "out"
          ? ("file" as const)
          : flag === "stdout"
            ? ("none" as const)
            : ("anything" as const),
    }));
    if (first === "find-tools" || first === "call-tool") {
      flags.push({
        flag: "help",
        description: "Everything about it",
        values: "none",
      });
    }
    return afterFlags(typed.slice(1), flags);
  }

  const tools = [...machineCatalog, ...(await recentCatalog(first))];
  if (!first) {
    const services = new Set(tools.map((tool) => commandOf(tool).service));
    return [
      ...[...services].map((service): Choice => [service, ""]),
      ...COMMANDS.map(({ name, text }): Choice => [name, text]),
    ];
  }
  const ofService = tools.filter((tool) => commandOf(tool).service === first);
  if (!action) {
    return ofService.map((tool) => [commandOf(tool).action, tool.description]);
  }
  const tool = ofService.find((each) => commandOf(each).action === action);
  if (!tool) return [];
  const flags = flagsOf(tool).map((flag) => ({
    flag: flag.flag,
    description: flag.description ?? "",
    values: valuesOf(flag),
  }));
  return afterFlags(rest, [
    ...flags,
    { flag: "help", description: "Everything about it", values: "none" },
  ]);
}

/** `agent-tools complete <words>`, for the scripts: what the last word can be. */
export async function complete(words: string[]): Promise<void> {
  const current = words.at(-1) ?? "";
  const choices = await choicesAfter(words.slice(0, -1));
  if (choices === "file") {
    process.exitCode = 3;
    return;
  }
  for (const [text, description] of choices) {
    if (!text.startsWith(current)) continue;
    // One line each, whatever a description holds.
    const [line = ""] = description.split("\n");
    console.log(`${text}\t${line.slice(0, 80)}`);
  }
}
