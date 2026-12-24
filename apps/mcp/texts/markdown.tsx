import { Fragment, type ReactNode } from "react";
import { count, markUp } from "./hidden";
import { sectionNamed } from "./link-names";
import styles from "./markdown.module.css";
import {
  MOST_CHARACTERS,
  nest,
  type Paragraph,
  type Part,
  paragraphsOf,
  readable,
  withoutSigns,
} from "./paragraphs";

/**
 * Where a link such as `memory.md` or `../setup.md` goes, as a path on this
 * site. Undefined for what isn't there: that's then only text. The link shows
 * no address, so name only what you know, and never build one from the address.
 */
export type LinkTo = (address: string) => string | undefined;

export interface Page {
  readonly linkTo?: LinkTo;
  /** The names of the sections that a link can go to. */
  readonly names: ReadonlySet<string>;
}

/** While one paragraph is shown: everything that a reader gets to see of it. */
interface Showing extends Page {
  readonly seen: string[];
  readonly isInLink?: boolean;
}

type Show = (part: Part, showing: Showing) => ReactNode;

const showAll = (parts: readonly Part[], show: Show, showing: Showing) =>
  parts.map((part, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: parts have no names, and never change places.
    <Fragment key={index}>{show(part, showing)}</Fragment>
  ));

/** Somebody else's text, and a note that a reader sees it. */
function say(text: string, { seen }: Showing): ReactNode {
  seen.push(text);
  return markUp(text);
}

const OUTSIDE = new Set(["https:", "http:", "mailto:"]);

/** A full address that's safe to open, as the browser reads it. */
function outside(address: string): string | undefined {
  const url = URL.parse(address);
  if (!url || !OUTSIDE.has(url.protocol)) return;
  // "https://github.com@example.com" doesn't go to GitHub.
  if (url.username || url.password) return;
  return url.href;
}

/** A path on this site, for another text or for a section of this one. */
function inside(address: string, { linkTo, names }: Page): string | undefined {
  const [, path = "", name] = /^([^#]*)(?:#(.*))?$/s.exec(address) ?? [];
  const section = name ? sectionNamed(readable(name)) : undefined;
  if (!path) return section && names.has(section) ? `#${section}` : undefined;
  if (/^[/\\]{2}/.test(path)) return;
  const found = linkTo?.(readable(path));
  if (!found || !/^\/(?![/\\])/.test(found)) return;
  return section ? `${found}#${encodeURIComponent(section)}` : found;
}

/** Whether a browser only wrote an address in another way, and took nothing out. */
function isSameAddress(one: string, other: string): boolean {
  const plain = (address: string) =>
    readable(address).toLowerCase().replace(/\/$/, "");
  return plain(one) === plain(other);
}

/**
 * The words, and where it goes: in full, unless the words say that already. A
 * link to what's surely on this site is only its words.
 */
function link(
  address: string,
  words: (showing: Showing) => ReactNode,
  showing: Showing,
): ReactNode {
  const own = inside(address, showing);
  const href = own ?? outside(address);
  const goesTo = own ? address : (href ?? address);

  const seen: string[] = [];
  const children = words({ ...showing, seen, isInLink: true });
  const said = seen.join("");
  // Nobody has checked the name of a section in another text, so that's shown.
  const isKnown = own !== undefined && said !== "" && !/[^#]#/.test(address);
  const isSaid = [/$/, /\/$/, /^mailto:/].some(
    (extra) => goesTo.replace(extra, "") === said,
  );
  const isShown = !isKnown && !isSaid;
  showing.seen.push(...seen);
  if (isKnown || isSaid) showing.seen.push(address, readable(address));
  else if (isSameAddress(address, goesTo)) {
    showing.seen.push(...newWords(readable(address), goesTo));
  }

  const all = (
    <>
      {children}
      {isShown && (
        <span className={styles.address}> ({say(goesTo, showing)})</span>
      )}
    </>
  );
  if (!href || showing.isInLink) return all;
  if (own) return <a href={own}>{all}</a>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow">
      {all}
    </a>
  );
}

/** What's in a line. Undefined for what it doesn't know, which `shownOf` then notices. */
function inline({ token, parts }: Part, showing: Showing): ReactNode {
  const all = (inner = showing) => showAll(parts, inline, inner);
  switch (token.type) {
    case "text":
      return say(token.content, showing);
    case "softbreak":
      return "\n";
    case "hardbreak":
      return <br />;
    case "code_inline":
      return <code>{say(token.content, showing)}</code>;
    case "strong_open":
      return <strong>{all()}</strong>;
    case "em_open":
      return <em>{all()}</em>;
    case "s_open":
      return <s>{all()}</s>;
    case "link_open":
      return link(String(token.attrGet("href") ?? ""), all, showing);
    case "image": {
      // Never loaded: whoever has it at that address would see that it was read.
      const words = (inner: Showing) => (
        <>
          Picture{token.content && ": "}
          {say(token.content, inner)}
        </>
      );
      return link(String(token.attrGet("src") ?? ""), words, showing);
    }
  }
}

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;
const SIDES = ["left", "center", "right"] as const;

const isTable = ({ token }: Part) => token.type === "table_open";

/** The number that a list starts with. */
const firstOf = ({ token }: Part) => Number(token.attrGet("start") ?? 1);

function cell({ token, parts }: Part, showing: Showing): ReactNode {
  const Cell = token.type === "th_open" ? "th" : "td";
  const side = SIDES.find(
    (side) => token.attrGet("style") === `text-align:${side}`,
  );
  return (
    <Cell style={side && { textAlign: side }}>
      {showAll(parts, block, showing)}
    </Cell>
  );
}

/** A wide one moves sideways in a box of its own. */
const Table = ({ children }: { children: ReactNode }) => (
  <div className={styles.wide}>
    <table>{children}</table>
  </div>
);

/** What starts on a line of its own. Undefined for what it doesn't know, as `inline`. */
function block(part: Part, showing: Showing): ReactNode {
  const { token, parts } = part;
  const all = () => showAll(parts, block, showing);
  switch (token.type) {
    case "inline":
      return showAll(nest(token.children ?? []), inline, showing);
    case "paragraph_open":
      return token.hidden ? all() : <p>{all()}</p>;
    case "heading_open": {
      const Heading = HEADINGS[Number(token.tag.slice(1)) - 1] ?? "h6";
      return <Heading id={part.id}>{all()}</Heading>;
    }
    case "hr":
      return <hr />;
    case "blockquote_open":
      return <blockquote>{all()}</blockquote>;
    case "bullet_list_open":
      return <ul>{all()}</ul>;
    case "ordered_list_open":
      return <ol start={firstOf(part)}>{all()}</ol>;
    case "list_item_open":
      // The list counts by itself.
      showing.seen.push(token.info);
      return <li>{all()}</li>;
    case "table_open":
      return <Table>{all()}</Table>;
    case "thead_open":
      return <thead>{all()}</thead>;
    case "tbody_open":
      return <tbody>{all()}</tbody>;
    case "tr_open":
      return <tr>{showAll(parts, cell, showing)}</tr>;
    case "code_block":
    case "fence": {
      const language = /^[\w+#.-]{1,20}$/.exec(token.info.trim())?.[0];
      return (
        <pre>
          {language && (
            <span className={styles.language}>{say(language, showing)}</span>
          )}
          <code>{say(token.content.replace(/\n$/, ""), showing)}</code>
        </pre>
      );
    }
  }
}

/** Words, and the characters that nobody can see. */
const TO_SEE =
  /[\p{L}\p{M}\p{N}]+|[[\p{C}\p{Default_Ignorable_Code_Point}]--[\n\r\t]]/gv;

const toSee = (text: string): string[] => text.match(TO_SEE) ?? [];

/** The words of one text that another one doesn't have. */
function newWords(text: string, other: string): string[] {
  const known = new Set(toSee(other));
  return toSee(text).filter((word) => !known.has(word));
}

/** Whether every word that's written was also shown, as many times. */
function isAllShown(text: string, seen: readonly string[]): boolean {
  const left = new Map<string, number>();
  for (const word of toSee(seen.join("\n"))) {
    left.set(word, (left.get(word) ?? 0) + 1);
  }
  for (const word of toSee(withoutSigns(text))) {
    const times = left.get(word) ?? 0;
    if (times === 0) return false;
    left.set(word, times - 1);
  }
  return true;
}

/**
 * A paragraph as Markdown shows it, or undefined when a reader would miss a
 * word: a comment, the third cell of a row in a table of two, or any trick that
 * nobody has thought of yet. An agent reads those, so its owner has to see them.
 */
function shownOf({ part, text }: Paragraph, page: Page): ReactNode | undefined {
  if (!part) return;
  const seen: string[] = [];
  const shown = block(part, { ...page, seen });
  return isAllShown(text, seen) ? shown : undefined;
}

/** The list or table around some of its points or rows. */
function Around({
  within: { part, place },
  page,
  children,
}: {
  within: NonNullable<Paragraph["within"]>;
  page: Page;
  children: ReactNode;
}) {
  if (part.token.type === "bullet_list_open") return <ul>{children}</ul>;
  if (part.token.type === "ordered_list_open") {
    return <ol start={firstOf(part) + place}>{children}</ol>;
  }
  // The first row says what the others are, so it's always there.
  const [head] = part.parts;
  return (
    <Table>
      {head && block(head, { ...page, seen: [] })}
      <tbody>{children}</tbody>
    </Table>
  );
}

/** What Markdown would leave out a part of. */
const Written = ({ text }: { text: string }) => (
  <div className={styles.written}>
    <div className={styles.note}>
      Shown as it's written, so that nothing is hidden
    </div>
    {markUp(text)}
  </div>
);

/** Paragraphs of a text that follow each other, in the lists and tables that they're from. */
export function showParagraphs(
  text: string,
  paragraphs: readonly Paragraph[],
  page: Page,
): ReactNode[] {
  const groups: { by: unknown; all: Paragraph[]; nodes: ReactNode[] }[] = [];
  for (const paragraph of paragraphs) {
    const shown = shownOf(paragraph, page);
    const { within } = paragraph;
    const by = shown === undefined ? Written : (within?.part ?? paragraph);
    let group = groups.at(-1);
    if (group?.by !== by) {
      group = { by, all: [], nodes: [] };
      groups.push(group);
    }
    group.all.push(paragraph);
    // `Around` has a table's first row already.
    if (within?.place === 0 && isTable(within.part)) continue;
    group.nodes.push(<Fragment key={paragraph.start}>{shown}</Fragment>);
  }

  return groups.map(({ by, all, nodes }) => {
    const [first, last] = [all[0], all.at(-1)];
    if (!first || !last) return [];
    if (by === Written) {
      const part = text.slice(first.start, last.end);
      return (
        <Written key={first.start} text={part.replaceAll(/\r\n?/g, "\n")} />
      );
    }
    if (!first.within) return nodes;
    return (
      <Around key={first.start} within={first.within} page={page}>
        {nodes}
      </Around>
    );
  });
}

/** For links from one section to another. */
export const namesIn = (paragraphs: readonly Paragraph[]) =>
  new Set(paragraphs.map(({ section }) => section));

/**
 * A text in Markdown that somebody else wrote, such as an agent. Its HTML stays
 * text, nothing in it is loaded, and a link says where it goes. A paragraph
 * that Markdown would hide a word of is shown as it's written.
 */
export function Markdown({ text, linkTo }: { text: string; linkTo?: LinkTo }) {
  const start = text.slice(0, MOST_CHARACTERS);
  const missing = text.length - start.length;
  const paragraphs = paragraphsOf(start);
  const page = { linkTo, names: namesIn(paragraphs) };
  return (
    <div className={styles.text} dir="auto">
      {paragraphs.length === 0 && <mark>[empty]</mark>}
      {showParagraphs(start, paragraphs, page)}
      {missing > 0 && (
        <p>
          <mark>[{count(missing, "more character")}, too long to show]</mark>
        </p>
      )}
    </div>
  );
}
