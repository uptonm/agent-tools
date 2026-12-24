import { expect, test } from "bun:test";
import { bitsOf, findIn, wordsIn } from "../apps/mcp/texts/find";

const find = (text: string, query: string, about = "") =>
  findIn(text, wordsIn(query), about);
const linesOf = (text: string, query: string) =>
  find(text, query).map(({ line }) => line);

const HOUSE = `Above it all.

# House

Café on the ground floor.

## Upstairs

- The **study** has two windows.
- The bath has none, see \`plan.txt\`.

| Room | Door |
| --- | --- |
| Attic | Blue |

### Upstairs

Another one with a study.
`;

test("capitals, accents and Markdown's signs don't matter", () => {
  expect(linesOf(HOUSE, "cafe GROUND")).toEqual(["Café on the ground floor."]);
  expect(linesOf(HOUSE, "café")).toEqual(["Café on the ground floor."]);
  expect(linesOf(HOUSE, "plan.txt")).toEqual([
    "The bath has none, see plan.txt.",
  ]);
  expect(linesOf(HOUSE, "blue attic")).toEqual(["Attic Blue"]);
  expect(linesOf("```sh\nrun  --me\n```", "--me")).toEqual(["run --me"]);
  expect(linesOf(HOUSE, "above")).toEqual(["Above it all."]);
});

test("each section is found once, with the link of its own heading", () => {
  expect(find(HOUSE, "study")).toEqual([
    {
      ...{ section: "section-upstairs", heading: "Upstairs" },
      line: "The study has two windows.",
    },
    {
      ...{ section: "section-upstairs-1", heading: "Upstairs" },
      line: "Another one with a study.",
    },
  ]);
  // The words may be in two paragraphs, and then the best one is shown.
  expect(linesOf(HOUSE, "windows study attic")).toEqual([
    "The study has two windows.",
  ]);
  expect(find(HOUSE, "study garden")).toEqual([]);
  // A heading alone is enough, also without anything below it.
  expect(find("# Only this", "only")).toEqual([
    { section: "section-only-this", heading: "Only this", line: "" },
  ]);
});

test("the title of the text counts for all of it", () => {
  expect(find(HOUSE, "home café", "Home")).toHaveLength(1);
  expect(find(HOUSE, "home garden", "Home")).toEqual([]);
  expect(find(HOUSE, "home", "Home")).toEqual([
    { section: "", heading: "", line: "Above it all." },
  ]);
  expect(find("", "home", "Home")).toEqual([
    { section: "", heading: "", line: "" },
  ]);
  expect(find(HOUSE, "", "Home")).toEqual([]);
});

test("a long paragraph is cut around what was found", () => {
  const [line = ""] = linesOf(
    `${"before ".repeat(300)}needle ${"after ".repeat(300)}`,
    "needle",
  );
  expect(line).toMatch(/^… before .* needle after .* after …$/);
  expect(line.length).toBeLessThan(250);
  const [start = ""] = linesOf(`needle ${"after ".repeat(300)}`, "needle");
  expect(start).toMatch(/^needle after .* …$/);
  // Without a space to cut at.
  const [whole = ""] = linesOf(`${"x".repeat(5_000)}needle`, "needle");
  expect(whole).toMatch(/^… x+needle$/);
  expect(whole.length).toBeLessThan(250);
});

test("shows where the words are in a line, and loses none of it", () => {
  const show = (line: string, query: string) =>
    bitsOf(line, wordsIn(query))
      .map(({ text, isFound }) => (isFound ? `[${text}]` : text))
      .join("");
  expect(show("The nightly Copy", "copy NIGHT")).toBe("The [night]ly [Copy]");
  // One sign can be several letters, or belong to the letter before it.
  expect(show("Café, cafe\u0301, \ufb01nd", "cafe fi")).toBe(
    "[Café], [cafe\u0301], [\ufb01]nd",
  );
  // Next to each other or into each other is one place.
  expect(show("banana", "ana nan")).toBe("b[anana]");
  expect(show("banana", "elephant")).toBe("banana");
  expect(show("\u{1f4f7} photo", "photo")).toBe("\u{1f4f7} [photo]");
  expect(bitsOf("", ["a"])).toEqual([]);
  expect(bitsOf("a", [])).toEqual([{ text: "a", isFound: false }]);
});
