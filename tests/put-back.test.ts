import { expect, test } from "bun:test";
import {
  addChange,
  type Change,
  checkChange,
  placeOf,
  putBackIn,
  readingOf,
  undoOf,
} from "../apps/mcp/suggestions/change";

// What it takes to put one change back later, whatever else has changed around it.

const TEXT = `# Backups

Every machine makes one.

## Nightly copy

The nightly copy starts at 2:00 AM.

- It covers the photos.
- It asks first.

| Day | Copy |
| --- | --- |
| Monday | Photos |
| Tuesday | Notes |

## Weekly copy

- It covers the notes.
- It asks first.
`;
const NIGHTLY = "The nightly copy starts at 2:00 AM.";
const LATER = "The nightly copy starts at 3:30 AM.";
const IN_NIGHTLY = "section-nightly-copy";
const IN_WEEKLY = "section-weekly-copy";

/** A change that was saved in a text: that text with it, and how to put it back. */
function saved(before: string, after: string, section?: string, text = TEXT) {
  const reading = readingOf(text);
  const wanted: Change = { before, after, section, why: "So." };
  const change = checkChange(reading, "a.md", wanted);
  const place = placeOf(reading, change);
  const next = addChange(text, change);
  const undo = place && undoOf(reading, place, change);
  if (!undo || next === undefined) throw new Error("It doesn't fit.");
  return { next, undo, back: (now = next) => putBackIn(now, undo) };
}

/** Every kind of change that an agent can make, in every place of the text. */
const CHANGES: Record<string, [string, string, string?]> = {
  "a paragraph": [NIGHTLY, LATER],
  "one becomes two": [NIGHTLY, `${LATER}\n\nIt takes an hour.`],
  "something below it": [NIGHTLY, `${NIGHTLY}\n\nIt takes an hour.`],
  "something above it": [NIGHTLY, `It takes an hour.\n\n${NIGHTLY}`],
  "a line more in it": [NIGHTLY, `${NIGHTLY}\nIt takes an hour.`],
  "a paragraph goes": [NIGHTLY, ""],
  "the title": ["# Backups", "# Copies"],
  "the title goes": ["# Backups", ""],
  "a heading": ["## Weekly copy", "## Monthly copy"],
  "a heading goes": ["## Weekly copy", ""],
  "a point": ["- It covers the photos.", "- It covers everything."],
  "a point below it": [
    "- It asks first.",
    "- It asks first.\n- It waits for an answer.",
    IN_WEEKLY,
  ],
  "the first point goes": ["- It covers the photos.", ""],
  "a point that's there twice goes": ["- It asks first.", "", IN_NIGHTLY],
  "the last point goes": ["- It asks first.", "", IN_WEEKLY],
  "a row": ["| Monday | Photos |", "| Monday | Everything |"],
  "a row goes": ["| Tuesday | Notes |", ""],
  "a point becomes a paragraph": ["- It covers the notes.", "Only the notes."],
};

for (const [name, change] of Object.entries(CHANGES)) {
  for (const end of ["\n", "\r\n"]) {
    const what = `${name}, with ${JSON.stringify(end)} at each end`;
    test(`it's exactly as before: ${what}`, () => {
      const text = TEXT.replaceAll("\n", end);
      const { next, back } = saved(...withSection(change), text);
      expect(next).not.toBe(text);
      expect(back()).toEqual({ text });
      // Once it's back, there's nothing to do.
      expect(back(text)).toBe("already");
    });
  }
}

function withSection([before, after, section]: [string, string, string?]) {
  return [before, after, section] as const;
}

test("what else has changed stays", () => {
  const { next, back } = saved(NIGHTLY, LATER);
  const others = next
    .replace("Every machine", "Each machine")
    .replace("- It asks first.\n\n|", "- It never asks.\n\n|")
    .replace("## Weekly copy", "## Monthly copy");
  expect(back(others)).toEqual({ text: others.replace(LATER, NIGHTLY) });
  // Also when the file has other line ends by now.
  const windows = others.replaceAll("\n", "\r\n");
  expect(back(windows)).toEqual({ text: windows.replace(LATER, NIGHTLY) });
});

test("it isn't put back when that paragraph is another one by now", () => {
  const { next, undo, back } = saved(NIGHTLY, LATER);
  const changed = [
    next.replace(LATER, `${LATER} Always.`),
    next.replace(LATER, `${LATER}\nAlways.`),
    next.replace(LATER, "It starts at noon."),
    next.replace(`${LATER}\n\n`, ""),
    // It's there, but in another section.
    next.replace("## Nightly copy", "## Copy at night"),
    // Twice, so nobody can tell which one it is.
    next.replace(LATER, `${LATER}\n\n${LATER}`),
    "",
  ];
  for (const text of changed) expect(back(text)).toBe("changed");
  expect(putBackIn(undefined, undo)).toBe("changed");
});

test("what was left out comes back below the one that was above it", () => {
  const { next, back } = saved("- It asks first.", "", IN_NIGHTLY);
  const more = next.replace(
    "- It covers the photos.\n",
    "- It covers the photos.\n- It's quick.\n",
  );
  expect(back(more)).toEqual({
    text: more.replace(
      "- It covers the photos.\n",
      "- It covers the photos.\n- It asks first.\n",
    ),
  });
  // Nobody knows where it was once that one is gone.
  const without = next.replace("- It covers the photos.\n\n", "");
  expect(without).not.toBe(next);
  expect(back(without)).toBe("changed");
});

test("two changes of the same paragraph are put back one after the other", () => {
  const first = saved(NIGHTLY, LATER);
  const second = saved(LATER, "It starts at noon.", undefined, first.next);
  expect(first.back(second.next)).toBe("changed");
  expect(second.back()).toEqual({ text: first.next });
  expect(first.back(first.next)).toEqual({ text: TEXT });
});
