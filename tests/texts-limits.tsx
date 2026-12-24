import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Changes } from "../apps/mcp/texts/changes";
import { compare } from "../apps/mcp/texts/compare";
import { Markdown } from "../apps/mcp/texts/markdown";
import { MOST_CHARACTERS } from "../apps/mcp/texts/paragraphs";
import { sectionsOf } from "../apps/mcp/texts/sections";

// The longest texts and the worst tricks. A test runs this on Bun, and on Node as the site does.

const LONGEST_MS = 2_000;
/** Of HTML, for a text of 200,000 characters. */
const LARGEST = 12_000_000;

const fill = (part: string, size = MOST_CHARACTERS) =>
  part.repeat(Math.ceil(size / part.length)).slice(0, size);

const words = (seed: number, count: number, end: string) =>
  Array.from({ length: count }, (_, i) => `w${(i * seed) % 7_919}${end}`).join(
    "",
  );

const table = `|${"a|".repeat(150)}\n|${"-|".repeat(150)}\n${"|\n".repeat(440)}\n`;

const PARTS = [
  "# A\n\nb *c*\n\n- d\n- e\n\n| f |\n| - |\n| g |\n\n1. h\n",
  "*a_ ",
  "*a*",
  "[a](",
  "![",
  "[",
  "](",
  "> ",
  "- ",
  "a\n- b\n",
  "a\n\n",
  "#\n",
  "[a]: b\n",
  "&amp;",
  "\\",
  "# a\n",
  "1. a\n",
  "<a ",
  "a",
  "\u200B",
  "\u0301",
  "a.",
  "`",
  "[a](https://b.c/d) ",
  "[a](#) ",
  "| a | b |\n|---|---|\n| 1 | 2 |\n\n",
  "|a\n",
  table,
  " ",
  "\t",
  "\r",
  ">\n",
  "---\na:",
];

/** Everything that was too slow or too large, or that didn't work at all. */
export function problems(): string[] {
  const found: string[] = [];
  const run = (name: string, show: () => ReactNode) => {
    const start = performance.now();
    const say = (problem: string) =>
      found.push(`${JSON.stringify(name).slice(0, 40)}: ${problem}`);
    try {
      const { length } = renderToStaticMarkup(show());
      if (length > LARGEST) say(`${length} characters`);
    } catch (error) {
      say(String(error));
    }
    const took = Math.round(performance.now() - start);
    if (took > LONGEST_MS) say(`${took} ms`);
  };
  const compared = (before: string, after: string, isWhole = false) => (
    <Changes difference={compare(before, after, { isWhole })} />
  );

  for (const part of PARTS) {
    const text = fill(part);
    run(`show ${part}`, () => <Markdown text={text} />);
    run(`split ${part}`, () => sectionsOf(text).length);
    run(`compare ${part}`, () => compared(text, `x ${text.slice(9)} y`));
    run(`all new ${part}`, () => compared("", text, true));
  }
  for (const sign of ["*", "**", "~~", "*a **"]) {
    const deep = `${`${sign}a `.repeat(9_000)}b${` a${sign}`.repeat(9_000)}`;
    run(`nested ${sign}`, () => <Markdown text={deep} />);
    run(`nested whole ${sign}`, () => compared(deep, `${deep}\n\nx`, true));
    run(`nested heading ${sign}`, () => sectionsOf(`# ${deep}`).length);
  }
  for (const count of [66_666, 200_000]) {
    const [a, b] = ["a\n\n".repeat(count), "b\n\n".repeat(count)];
    for (const isWhole of [false, true]) {
      run(`${count} other paragraphs`, () => compared(a, b, isWhole));
      run(`${count} new paragraphs`, () => compared("", a, isWhole));
    }
  }
  run("every other word", () => compared(fill("a b "), fill("a c ")));
  run("other words", () =>
    compared(words(3, 30_000, " "), words(5, 30_000, " ")),
  );
  run("other named paragraphs", () =>
    compared(words(3, 25_000, "\n\n"), words(5, 25_000, "\n\n")),
  );
  // Every one of them alone is still short enough to look for the fewest edits.
  const signs = Array.from({ length: 302 }, (_, i) =>
    String.fromCharCode(0x4e00 + i),
  );
  const point = (all: string[]) => fill(`- ${all.join("")}\n`);
  run("points turned around", () =>
    compared(point(signs), point(signs.toReversed())),
  );
  const spec = PARTS[0] ?? "";
  run("a megabyte", () =>
    compared(fill(spec, 1_000_000), fill(`x${spec}`, 1_000_000)),
  );
  run("a megabyte to show", () => <Markdown text={fill("word ", 1_000_000)} />);
  return found;
}

if (process.argv[2] === "print") console.log(JSON.stringify(problems()));
