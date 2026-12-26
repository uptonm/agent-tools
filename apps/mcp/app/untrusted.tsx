import type { ReactNode } from "react";

import { count, markUp } from "../texts/hidden";
import { Markdown } from "../texts/markdown";
import "./untrusted.css";

/** Longer than this is folded, so what comes after stays in reach. */
const SHOWN_CHARACTERS = 600;
const SHOWN_LINES = 12;
/** Longer than this isn't sent at all, so nobody can make a page too large to open. */
const MOST_CHARACTERS = 20_000;

/** Where long text is folded: after so many characters or lines, and never inside a character. */
function foldAt(text: string, shown = SHOWN_CHARACTERS): number {
  const start = Array.from(text.slice(0, shown * 2))
    .slice(0, shown)
    .join("");
  return start.split("\n").slice(0, SHOWN_LINES).join("\n").length;
}

/** Whether some of the text is out of sight at first. */
export const isFolded = (text: string) => foldAt(text) < text.length;

/** More than any line has room for. */
const LINE_CHARACTERS = 300;

/** As much as a line has room for, with "…" when that isn't all. */
function lineOf(text: string): ReactNode {
  const end = foldAt(text, LINE_CHARACTERS);
  return (
    <>
      {text === "" ? <mark>[empty]</mark> : markUp(text.slice(0, end))}
      {end < text.length && "…"}
    </>
  );
}

/** The same box in one line, cut with "…" where the room ends. For a row that leads to all of it. */
export const UntrustedLine = ({ text }: { text: string }) => (
  <span className="untrusted line" dir="auto">
    {lineOf(text)}
  </span>
);

/** The words that a service has for a button, on as many lines as they take. */
export const ButtonWords = ({ text }: { text: string }) => (
  <span className="own-words" dir="auto">
    {lineOf(text)}
  </span>
);

/**
 * What an agent or a machine calls itself, as plain text on one line. It can
 * be anything, "Approved by you" as well. So its weight shows where it starts and
 * ends, and an agent's Address always goes next to it.
 */
export const Name = ({
  text,
  isWhole,
}: {
  text: string;
  /** For where the owner decides by it: all of it, on as many lines as it takes. */
  isWhole?: boolean;
}) => (
  <span className={isWhole ? "own-name whole" : "own-name"} dir="auto">
    {isWhole ? markUp(text) : lineOf(text)}
  </span>
);

/**
 * An address that's only there to read. For where an agent is, it's
 * `AgentPlace`, which says whether that's proven.
 */
export const Address = ({
  text,
  isWhole,
  says,
}: {
  text: string;
  /** Our words in front, in the same box: whose claim the text is. */
  says?: string;
  /**
   * For where the owner decides about it: on as many lines as it takes. Its end
   * says whose it is, and an agent can have a second one after the first.
   */
  isWhole?: boolean;
}) => (
  <span className={isWhole ? "own-address whole" : "own-address"} dir="ltr">
    {says !== undefined && <span className="own-says">{says} </span>}
    {isWhole ? markUp(text) : lineOf(text)}
  </span>
);

/**
 * Text that somebody else wrote, such as an agent, in a box of its own. It
 * can't leave the box, hide a part of itself or become a link. Long text is
 * folded, and says how much more there is. Very long text is cut, and says so.
 */
export function Untrusted({
  text,
  shown,
  whole = false,
}: {
  text: string;
  /** How many characters to show before the rest is folded. For lists, where the usual is a lot. */
  shown?: number;
  /** For values already checked against the request length limit. */
  whole?: boolean;
}) {
  const lines = text.replaceAll("\r\n", "\n");
  const fold = whole ? lines.length : foldAt(lines, shown);
  const rest = lines.slice(fold);
  const missing = rest.length - MOST_CHARACTERS;
  return (
    <div className="untrusted" dir="auto">
      {text === "" ? <mark>[empty]</mark> : markUp(lines.slice(0, fold))}
      {rest !== "" && (
        <details>
          <summary>
            Not all of it: {count(rest.length, "more character")}
          </summary>
          {markUp(rest.slice(0, MOST_CHARACTERS))}
          {missing > 0 && (
            <mark>[{count(missing, "more character")}, too long to show]</mark>
          )}
        </details>
      )}
    </div>
  );
}

/** The same for Markdown in a request. All of it is there, so what comes after can be far below. */
export const UntrustedMarkdown = ({ text }: { text: string }) => (
  <div className="untrusted markdown">
    <Markdown text={text} isInRequest />
  </div>
);
