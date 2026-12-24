import type { Block } from "../blocks";
import { sameOrder } from "../same-order";
import { count } from "../words";
import type { Printed } from "./run";

/** Finds what the CLI prints differently, and writes it as a diff. */

/** Lines around a change, so that somebody finds the place. */
const AROUND = 2;
/** Of one diff. Nobody reads more of it here. */
const MOST_LINES = 60;

interface Line {
  sign: " " | "-" | "+";
  text: string;
}

function diff(before: string, after: string): Line[] {
  const [old, now] = [before.split("\n"), after.split("\n")];
  const lines: Line[] = [];
  let [i, j] = [0, 0];
  const upTo = (oldEnd: number, nowEnd: number) => {
    for (; i < oldEnd; i++) lines.push({ sign: "-", text: old[i] ?? "" });
    for (; j < nowEnd; j++) lines.push({ sign: "+", text: now[j] ?? "" });
  };
  for (const [oldAt, nowAt] of sameOrder(old, now)) {
    upTo(oldAt, nowAt);
    lines.push({ sign: " ", text: old[i] ?? "" });
    i++;
    j++;
  }
  upTo(old.length, now.length);
  return lines;
}

/** The changes with some lines around them, as GitHub colors them. */
function writeDiff(lines: Line[]): string {
  const isNear = (at: number) =>
    lines
      .slice(Math.max(0, at - AROUND), at + AROUND + 1)
      .some(({ sign }) => sign !== " ");
  const shown: string[] = [];
  let isGap = false;
  for (const [at, { sign, text }] of lines.entries()) {
    if (isNear(at)) {
      if (isGap && shown.length > 0) shown.push("  …");
      // A long line, such as one of JSON, only says that it's there.
      shown.push(
        `${sign} ${text.length > 300 ? `${text.slice(0, 300)}…` : text}`,
      );
      isGap = false;
    } else isGap = true;
  }
  const more = shown.length - MOST_LINES;
  const cut =
    more > 0
      ? [...shown.slice(0, MOST_LINES), `  … ${more} more lines`]
      : shown;
  // Longer than any fence in the text.
  return `~~~~diff\n${cut.join("\n")}\n~~~~`;
}

/** `agent-tools linear get-issue --issue ENG-12` belongs to `linear get-issue`. */
const toolOf = (command: string) => command.split(" ").slice(1, 3).join(" ");

/** By service: `linear`: `get-issue`, `list-issues`. */
function listTools(tools: string[]) {
  const byService = Map.groupBy(tools, (tool) => tool.split(" ")[0] ?? "");
  return Array.from(byService, ([service, all]) => {
    const names = all.map((tool) => `\`${tool.split(" ")[1]}\``).sort();
    return `- **${service}:** ${names.join(", ")}`;
  }).join("\n");
}

/** What a call gives comes first, then a tool's help, and then a service's list of tools. */
function rankOf(command: string) {
  if (command.endsWith("--help")) return 1;
  return command.split(" ").length > 2 ? 0 : 2;
}

export function compareOutput(
  before: Printed,
  after: Printed,
  base: string,
): { summary: string; blocks: Block[] } {
  const helpOf = (printed: Printed) =>
    new Set(
      Object.keys(printed)
        .filter((command) => command.endsWith("--help"))
        .map(toolOf),
    );
  const [old, now] = [helpOf(before), helpOf(after)];
  const added = [...now].filter((tool) => !old.has(tool));
  const gone = [...old].filter((tool) => !now.has(tool));

  const same = Object.keys(after).filter((command) => command in before);
  /** Many commands can change in the same way. That's one thing to look at. */
  const changes = new Map<string, { commands: string[]; lines: Line[] }>();
  for (const command of same) {
    const [one = "", other = ""] = [before[command], after[command]];
    if (one === other) continue;
    const lines = diff(one, other);
    const key = lines
      .filter(({ sign }) => sign !== " ")
      .map(({ sign, text }) => sign + text)
      .join("\n");
    const change = changes.get(key) ?? { commands: [], lines };
    change.commands.push(command);
    changes.set(key, change);
  }

  const blocks: Block[] = [...changes.values()]
    .sort(
      (one, other) =>
        rankOf(one.commands[0] ?? "") - rankOf(other.commands[0] ?? "") ||
        other.commands.length - one.commands.length,
    )
    .map(({ commands: [first = "", ...others], lines }) => {
      const name = `<code>${Bun.escapeHTML(first)}</code>`;
      const more = count(others.length, "other command");
      return {
        title: others.length > 0 ? `${name} and ${more}` : name,
        text: writeDiff(lines),
      };
    });
  if (gone.length > 0) {
    blocks.unshift({
      title: `${count(gone.length, "tool")} gone`,
      text: listTools(gone),
    });
  }
  if (added.length > 0) {
    blocks.unshift({
      title: `${count(added.length, "new tool")}`,
      text: listTools(added),
    });
  }

  const compared = `${count(same.length, "command")} of the CLI compared with \`${base}\`, and what they print`;
  /** Those that no test has a good call for. */
  const called = new Set(
    Object.keys(after)
      .filter((command) => !command.endsWith("--help"))
      .map(toolOf),
  );
  const uncalled = [...now].filter((tool) => !called.has(tool)).length;
  const others = same.filter((each) => before[each] !== after[each]).length;
  const parts = [
    others > 0
      ? `${count(others, "prints", "print")} something else`
      : "They all print the same",
    added.length > 0
      ? `${count(added.length, "tool is", "tools are")} new`
      : "no tool is new",
    gone.length > 0
      ? `${count(gone.length, "is", "are")} gone`
      : "none is gone",
  ];
  return {
    summary: [
      blocks.length > 0
        ? `**${compared}.** ${parts.slice(0, -1).join(", ")}, and ${parts.at(-1)}.`
        : `**${compared}: all the same.**`,
      uncalled > 0 &&
        `Of ${count(uncalled, "tool")}, only the help is compared, because the tests have no call for them.`,
    ]
      .filter(Boolean)
      .join(" "),
    blocks,
  };
}
