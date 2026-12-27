import { Fragment, type ReactNode } from "react";
import { destinationOf, type LinkTo, type Page } from "./addresses";
import { Along } from "./along";
import { count, markUp } from "./hidden";
import styles from "./markdown.module.css";
import {
  MOST_CHARACTERS,
  nest,
  type Paragraph,
  type Part,
  paragraphsOf,
} from "./paragraphs";

/** Emphasis in emphasis, and so on. React can't show a thousand levels. */
const MOST_LEVELS = 20;
/** Lists and quotes in each other, in pixels. A phone would have no room left for the words. */
const MOST_INDENT = 220;
/** How far a quote moves to the right, with its line. */
const QUOTE = 15;
/** And a list, unless its numbers are longer. The styles have both. */
const LIST = 24;
/** Where a table may not move sideways. With more, a phone would have room for some letters of each. */
const MOST_COLUMNS = 5;

/** While one paragraph is shown. */
interface Showing extends Page {
  readonly along: Along;
  readonly level: number;
  /** How far it's to the right, in pixels. */
  readonly indent: number;
  readonly isInLink?: boolean;
}

type Show = (part: Part, showing: Showing) => ReactNode;

const showAll = (parts: readonly Part[], show: Show, showing: Showing) =>
  parts.map((part, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: parts have no names, and never change places.
    <Fragment key={index}>{show(part, showing)}</Fragment>
  ));

/** Somebody else's text, and how it's written if that's not the same. */
function say(text: string, { along }: Showing, written = text): ReactNode {
  along.take(written);
  along.see(text);
  return markUp(text);
}

/** With where it goes next to its words. */
function link(
  { token, parts }: Part,
  words: () => ReactNode,
  showing: Showing,
): ReactNode {
  const { along } = showing;
  const isPicture = token.type === "image";
  const [first, ...others] = parts;
  const isText = first?.token.type === "text" && others.length === 0;
  const { href, isOutside, notes, written } = destinationOf(
    token,
    isText ? first.token.content : undefined,
    showing,
  );

  if (token.markup === "autolink") along.take("<");
  else along.take(isPicture ? "![" : "[");
  const children = words();
  if (token.markup === "autolink") along.take(">");
  else {
    along.take("]");
    // One with only a name says somewhere else where it goes, as `[a]` or `[a][]`.
    if (token.meta?.label !== undefined) along.tryTake("[]");
    else along.take(`(${written.address}${written.title})`);
  }

  along.see(notes.join());
  const all = (
    <>
      {children}
      {notes.length > 0 && (
        <span className={styles.address}> ({markUp(notes.join(", "))})</span>
      )}
    </>
  );
  if (!href || showing.isInLink || showing.isInRequest) return all;
  if (!isOutside) return <a href={href}>{all}</a>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow">
      {all}
    </a>
  );
}

/** What's in a line. What it doesn't know isn't shown, and `along` is lost. */
function inline(part: Part, showing: Showing): ReactNode {
  const { token, parts } = part;
  const { along, level, isInLink } = showing;
  if (level > MOST_LEVELS) return along.lose();
  const inner = { ...showing, level: level + 1 };
  const marked = () => {
    along.take(token.markup);
    const all = showAll(parts, inline, inner);
    along.take(token.markup);
    return all;
  };
  switch (token.type) {
    case "text":
      return say(token.content, showing, token.markup);
    // A link is one line, so its words can't look like something above its address.
    case "softbreak":
      return isInLink ? " " : "\n";
    case "hardbreak":
      along.skipSigns("line that goes on");
      along.break();
      return isInLink ? " " : <br />;
    case "code_inline": {
      const { content, markup } = token;
      return (
        <code>{say(content, showing, `${markup}${content}${markup}`)}</code>
      );
    }
    case "strong_open":
      return <strong>{marked()}</strong>;
    case "em_open":
      return <em>{marked()}</em>;
    case "s_open":
      return <s>{marked()}</s>;
    case "link_open": {
      const words = () => showAll(parts, inline, { ...inner, isInLink: true });
      return link(part, words, showing);
    }
    case "image": {
      // Never loaded: whoever has it at that address would see that it was read.
      const words = () => (
        <>
          Picture{token.content && ": "}
          {say(token.content, showing)}
        </>
      );
      return link(part, words, showing);
    }
    default:
      return along.lose();
  }
}

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;
const SIDES = ["left", "center", "right"] as const;

const isTable = ({ token }: Part) => token.type === "table_open";

function cell({ token, parts }: Part, showing: Showing): ReactNode {
  const Cell = token.type === "th_open" ? "th" : "td";
  const side = SIDES.find(
    (side) => token.attrGet("style") === `text-align:${side}`,
  );
  showing.along.skipSigns("side of a cell");
  return (
    <Cell style={side && { textAlign: side }}>
      {showAll(parts, block, showing)}
    </Cell>
  );
}

function row({ parts }: Part, showing: Showing): ReactNode {
  const { along, isInRequest } = showing;
  if (isInRequest && parts.length > MOST_COLUMNS) return along.lose();
  const cells = showAll(parts, cell, showing);
  along.skipSigns("side of a cell");
  if (parts[0]?.token.type === "th_open") {
    along.skipSigns("line under a table's first row");
  }
  return <tr>{cells}</tr>;
}

/** With the number that's written, also when the list doesn't count. */
function point({ token, parts }: Part, showing: Showing): ReactNode {
  const { along } = showing;
  const number = token.info ? Number(token.info) : undefined;
  if (number !== undefined && String(number) !== token.info) along.lose();
  along.take(token.info + token.markup);
  return <li value={number}>{showAll(parts, block, showing)}</li>;
}

/** A wide one moves sideways in a box of its own. In a request, it's as wide as there's room. */
const Table = ({
  page: { isInRequest },
  children,
}: {
  page: Page;
  children: ReactNode;
}) => (
  <div className={isInRequest ? styles.whole : styles.wide}>
    <table>{children}</table>
  </div>
);

const rooms = new WeakMap<Part, number>();

/** How far a list moves to the right, in pixels: as far as its longest number needs. */
function roomOf(list: Part): number {
  let room = rooms.get(list);
  if (room === undefined) {
    let digits = 0;
    for (const { token } of list.parts) {
      digits = Math.max(digits, token.info.length);
    }
    room = Math.max(LIST, 12 + 10 * digits);
    rooms.set(list, room);
  }
  return room;
}

function List({ of, children }: { of: Part; children: ReactNode }) {
  if (of.token.type === "bullet_list_open") return <ul>{children}</ul>;
  const room = roomOf(of);
  return (
    <ol style={room > LIST ? { paddingInlineStart: room } : undefined}>
      {children}
    </ol>
  );
}

/** What starts on a line of its own. The same as `inline` for what it doesn't know. */
function block(part: Part, showing: Showing): ReactNode {
  const { token, parts } = part;
  const { along } = showing;
  const all = () => showAll(parts, block, showing);
  const moved = (by: number) => {
    const indent = showing.indent + by;
    if (indent > MOST_INDENT) return along.lose();
    return showAll(parts, block, { ...showing, indent });
  };
  switch (token.type) {
    case "inline":
      return showAll(nest(token.children ?? []), inline, showing);
    case "paragraph_open":
      return token.hidden ? all() : <p>{along.notEmpty(all)}</p>;
    case "heading_open": {
      const Heading = HEADINGS[Number(token.tag.slice(1)) - 1] ?? "h6";
      const isUnderlined = !token.markup.startsWith("#");
      if (!isUnderlined) along.take(token.markup);
      const words = along.notEmpty(all);
      along.skipSigns(
        isUnderlined ? "line under a heading" : "end of a heading",
      );
      return <Heading id={part.id}>{words}</Heading>;
    }
    case "hr":
      along.take(token.markup);
      return <hr />;
    case "blockquote_open":
      return (
        <blockquote>
          {along.notEmpty(() => along.inQuote(() => moved(QUOTE)))}
        </blockquote>
      );
    case "bullet_list_open":
    case "ordered_list_open":
      return <List of={part}>{moved(roomOf(part))}</List>;
    case "list_item_open":
      return point(part, showing);
    case "table_open":
      return <Table page={showing}>{all()}</Table>;
    case "thead_open":
      return <thead>{all()}</thead>;
    case "tbody_open":
      return <tbody>{all()}</tbody>;
    case "tr_open":
      return row(part, showing);
    case "code_block":
      return (
        <pre>
          <code>{say(token.content.replace(/\n$/, ""), showing)}</code>
        </pre>
      );
    case "fence": {
      along.take(token.markup);
      const info = token.info.trim();
      const language = info && say(info, showing);
      const code = say(token.content.replace(/\n$/, ""), showing);
      along.skipSigns("end of code");
      return (
        <pre>
          {language && <span className={styles.language}>{language}</span>}
          <code>{code}</code>
        </pre>
      );
    }
    default:
      return along.lose();
  }
}

/**
 * A paragraph as Markdown shows it, or undefined when a reader would miss any
 * of it: a comment, the third cell of a row in a table of two, or a trick that
 * nobody has thought of yet. An agent reads those, so its owner has to see them.
 */
function shownOf(
  { part, text, within }: Paragraph,
  page: Page,
): ReactNode | undefined {
  if (!part) return;
  const along = new Along(text);
  const indent = within && !isTable(within.part) ? roomOf(within.part) : 0;
  const shown = block(part, { ...page, along, level: 0, indent });
  return along.isDone ? shown : undefined;
}

/** The names of all headings in a part, also of those in a quote or a list. */
const namesOf = ({ part }: Pick<Paragraph, "part">): string[] => {
  if (!part) return [];
  if (part.id !== undefined) return [part.id];
  return part.parts.flatMap((inner) => namesOf({ part: inner }));
};

/** For links to headings that aren't shown as headings. */
export const Names = ({ of }: { of: Pick<Paragraph, "part"> }) =>
  namesOf(of).map((name) => <span key={name} id={name} />);

/** The list or table around some of its points or rows. */
function Around({
  within: { part },
  page,
  children,
}: {
  within: NonNullable<Paragraph["within"]>;
  page: Page;
  children: ReactNode;
}) {
  if (!isTable(part)) return <List of={part}>{children}</List>;
  // The first row says what the others are, so it's always there.
  const [head] = part.parts;
  return (
    <Table page={page}>
      {head &&
        block(head, { ...page, along: new Along(""), level: 0, indent: 0 })}
      <tbody>{children}</tbody>
    </Table>
  );
}

/** What Markdown would leave out a part of. */
function Written({
  text,
  paragraphs,
}: {
  text: string;
  paragraphs: readonly Paragraph[];
}) {
  const nodes: ReactNode[] = [];
  let start = paragraphs[0]?.start ?? 0;
  const showTo = (end?: number) => {
    nodes.push(markUp(text.slice(start, end).replaceAll("\r\n", "\n")));
    start = end ?? start;
  };
  for (const paragraph of paragraphs) {
    if (namesOf(paragraph).length === 0) continue;
    showTo(paragraph.start);
    nodes.push(<Names key={paragraph.start} of={paragraph} />);
  }
  showTo(paragraphs.at(-1)?.end);
  return (
    <div className={styles.written}>
      <div className={styles.note}>
        Shown as it's written, so that nothing is hidden
      </div>
      {nodes}
    </div>
  );
}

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
    const [first] = all;
    if (!first) return [];
    if (by === Written) {
      return <Written key={first.start} text={text} paragraphs={all} />;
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
  new Set(paragraphs.flatMap(namesOf));

/**
 * A text in Markdown that somebody else wrote, such as an agent. Its HTML stays
 * text, nothing in it is loaded, and a link says where it goes. A paragraph
 * that Markdown would hide some of is shown as it's written. When `isTooLong`,
 * the end is missing, and nobody may say yes to the text.
 */
export function Markdown({
  text,
  linkTo,
  isInRequest,
  className,
  from = 0,
  until = Infinity,
}: {
  text: string;
  linkTo?: LinkTo;
  /** Where the owner decides about something: a link only says where it would go, and everything wraps, so they see all of it. */
  isInRequest?: boolean;
  className?: string;
  /** A reader can lay out its introduction separately. Parse the whole text for links and heading IDs. */
  from?: number;
  until?: number;
}) {
  const start = text.slice(0, MOST_CHARACTERS);
  const missing = text.length - start.length;
  const paragraphs = paragraphsOf(start);
  const page = { linkTo, isInRequest, names: namesIn(paragraphs) };
  const shown = paragraphs.filter(
    ({ start }) => start >= from && start < until,
  );
  return (
    <div
      className={className ? `${styles.text} ${className}` : styles.text}
      dir="auto"
    >
      {paragraphs.length === 0 && <mark>[empty]</mark>}
      {showParagraphs(start, shown, page)}
      {missing > 0 && until === Infinity && (
        <p>
          <mark>[{count(missing, "more character")}, too long to show]</mark>
        </p>
      )}
    </div>
  );
}
