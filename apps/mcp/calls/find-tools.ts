import type { Tool } from "@agent-tools/internal";
import type { AnyToolbox } from "../toolboxes";

/** As many as come with everything needed to call them. */
const FOUND_IN_FULL = 8;
/** As many more by name only. Asking for one by its name gets all of it. */
const FOUND_BY_NAME = 40;

/** Too common to say what somebody wants. */
const EMPTY_WORDS = new Set(
  "a an the my me i it is are was be do does did can to of on in at by and or for from with what which who how when that this there have has get show give tell please want need all any some now".split(
    " ",
  ),
);

/** "Wi-Fi" is one word. */
const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .replaceAll("-", "")
    .match(/[\p{L}\d]+/gu) ?? [];

/** "disk" and "disks", "deploy" and "deployment", or "mail" and "gmail" are close enough. "rang" and "range" aren't. */
function isLike(one: string, other: string): boolean {
  const [short, long] = one.length < other.length ? [one, other] : [other, one];
  return (
    long === short ||
    long === `${short}s` ||
    (short.length >= 5 && long.startsWith(short)) ||
    (short.length >= 4 && long.endsWith(short))
  );
}

interface PreparedWords {
  readonly names: readonly string[];
  readonly description: readonly string[];
  readonly about: readonly string[];
}

// The name is stable and the description can have one extra line for Ask.
const wordsByTool = new Map<string, PreparedWords>();

function toolWords({ label, about }: AnyToolbox, tool: Tool): PreparedWords {
  const key = JSON.stringify([
    tool.name,
    label,
    about,
    tool.title,
    tool.description,
  ]);
  const saved = wordsByTool.get(key);
  if (saved) return saved;
  const prepared = {
    names: wordsOf(
      `${label} ${tool.name}${tool.fromApi ? ` ${tool.title ?? ""}` : ""}`,
    ),
    description: wordsOf(tool.description),
    about: wordsOf(about),
  };
  wordsByTool.set(key, prepared);
  return prepared;
}

/** How well a word fits a tool. Its name says more about it than the rest. */
function fit(
  word: string,
  { names, description, about }: PreparedWords,
): number {
  const isIn = (words: readonly string[]) =>
    words.some((each) => isLike(each, word));
  if (isIn(names)) return 2;
  if (isIn(description)) return 1;
  return isIn(about) ? 0.5 : 0;
}

/**
 * The tools that fit what an agent wants to do, best first. A word counts for
 * much more when few tools have it, so "list" hardly matters.
 */
export function findTools(
  toolboxes: readonly AnyToolbox[],
  wanted: string,
): { tools: Tool[]; others: string[]; notShown: number } {
  const named = new Set(wanted.match(/[\w-]+/g));
  const all = toolboxes.flatMap((toolbox) =>
    toolbox.tools.map((tool) => ({
      prepared: toolWords(toolbox, tool),
      tool,
      // One that's asked for by its exact name comes first.
      score: named.has(tool.name) ? Number.MAX_VALUE : 0,
    })),
  );
  const words = new Set(wordsOf(wanted).filter((w) => !EMPTY_WORDS.has(w)));
  for (const word of words) {
    const fits = all.map(({ prepared }) => fit(word, prepared));
    // Never 0: an agent with one service may ask for it by its name.
    const rarity =
      Math.log((all.length + 1) / fits.filter(Boolean).length) ** 2;
    for (const [index, each] of all.entries()) {
      if (fits[index])
        each.score += fits[index] * rarity * (each.tool.fromApi ? 0.5 : 1);
    }
  }
  const found = all
    .filter(({ score }) => score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(!!a.tool.fromApi) - Number(!!b.tool.fromApi),
    )
    .map(({ tool }) => tool);
  return {
    tools: found.slice(0, FOUND_IN_FULL),
    others: found
      .slice(FOUND_IN_FULL, FOUND_IN_FULL + FOUND_BY_NAME)
      .map(({ name }) => name),
    notShown: Math.max(0, found.length - FOUND_IN_FULL - FOUND_BY_NAME),
  };
}
