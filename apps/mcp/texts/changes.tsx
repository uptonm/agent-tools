import type { ReactNode } from "react";
import styles from "./changes.module.css";
import { compare, isSame, type Piece, type Step } from "./compare";
import { count, markUp } from "./hidden";
import { type LinkTo, namesIn, type Page, showParagraphs } from "./markdown";
import markdown from "./markdown.module.css";
import { MOST_CHARACTERS, type Paragraph, wordsOf } from "./paragraphs";

/** Words that stay are cut in the middle when they're longer than this. */
const STAYS = 600;
/** What's left of them at each end. */
const END = 200;

const Note = ({ children }: { children: ReactNode }) => (
  <p className={markdown.note}>{children}</p>
);

const show = (text: string) => markUp(text.replaceAll(/\r\n?/g, "\n"));

function PieceOf({ piece, isWhole }: { piece: Piece; isWhole?: boolean }) {
  const { text, isChanged } = piece;
  if (isChanged) return <span className={styles.word}>{show(text)}</span>;
  if (isWhole || text.length <= STAYS) return show(text);
  return (
    <>
      {show(text.slice(0, END))}
      <span className={markdown.note}>
        {` [${count(text.length - 2 * END, "more character")} that stay the same] `}
      </span>
      {show(text.slice(-END))}
    </>
  );
}

/** One version of a paragraph, with its changed words marked, as it's written. */
function Version({
  isNew,
  pieces,
  isWhole,
}: {
  isNew: boolean;
  pieces: readonly Piece[];
  isWhole?: boolean;
}) {
  const Tag = isNew ? "ins" : "del";
  return (
    <Tag className={styles.version}>
      <span aria-hidden="true">{isNew ? "+" : "−"}</span>
      <span className="ls-sr">{isNew ? "Comes: " : "Goes: "}</span>
      <span className={styles.text} dir="auto">
        {pieces.map((piece, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: pieces have no names, and never change places.
          <PieceOf key={index} piece={piece} isWhole={isWhole} />
        ))}
      </span>
    </Tag>
  );
}

const all = ({ text }: Paragraph): Piece[] => [{ text, isChanged: false }];

function Change({ step, isWhole }: { step: Step; isWhole?: boolean }) {
  const { before, after, words } = step;
  const isOnlySpaces =
    words && ![...words.goes, ...words.comes].some((piece) => piece.isChanged);
  return (
    <div className={styles.change}>
      {isOnlySpaces && <Note>Only spaces or line breaks are different</Note>}
      {before && !isOnlySpaces && (
        <Version
          isNew={false}
          pieces={words?.goes ?? all(before)}
          isWhole={isWhole || !words}
        />
      )}
      {after && (
        <Version
          isNew
          pieces={words?.comes ?? all(after)}
          isWhole={isWhole || !words}
        />
      )}
    </div>
  );
}

const lengthOf = ({ before, after }: Step) =>
  (before?.text.length ?? 0) + (after?.text.length ?? 0);

/** As many as a page can hold. */
function firstOf(steps: readonly Step[]): readonly Step[] {
  let length = 0;
  const end = steps.findIndex((step) => {
    length += lengthOf(step);
    return length > 2 * MOST_CHARACTERS;
  });
  return end < 0 ? steps : steps.slice(0, end);
}

const sectionOf = ({ before, after }: Step) => (after ?? before)?.section ?? "";

/** The words of each heading, by the name of its section. */
function titlesOf(steps: readonly Step[]): Map<string, string> {
  const titles = new Map<string, string>();
  for (const { before, after } of steps) {
    for (const paragraph of [before, after]) {
      const { part, section } = paragraph ?? {};
      if (section && part?.id === section) titles.set(section, wordsOf(part));
    }
  }
  return titles;
}

const isHeading = ({ before, after }: Step) =>
  (after ?? before)?.part?.id !== undefined;

function onlyChanges(steps: readonly Step[], titles: Map<string, string>) {
  let section = "";
  return steps.map((step, index) => {
    const isOther = sectionOf(step) !== section;
    section = sectionOf(step);
    const title = titles.get(section);
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: changes have no names, and never change places.
      <div key={index}>
        {isOther && title && !isHeading(step) && (
          <h3 className={styles.section} dir="auto">
            {markUp(title)}
          </h3>
        )}
        <Change step={step} />
      </div>
    );
  });
}

/** The new text, with every change in its place. */
function inPlace(steps: readonly Step[], text: string, page: Page) {
  const nodes: ReactNode[] = [];
  let same: Paragraph[] = [];
  const showSame = () => {
    nodes.push(...showParagraphs(text, same, page));
    same = [];
  };
  for (const [index, step] of steps.entries()) {
    if (isSame(step)) {
      if (step.after) same.push(step.after);
      continue;
    }
    showSame();
    nodes.push(<Change key={`change ${index}`} step={step} isWhole />);
  }
  showSame();
  return nodes;
}

/**
 * What goes and what comes between two versions of a text, by paragraph, with
 * the changed words marked. A changed paragraph is shown as it's written,
 * because that's what is saved.
 */
export function Changes({
  before,
  after,
  isWhole,
  linkTo,
}: {
  before: string;
  after: string;
  /** Shows what stays too, so the whole new text is there. */
  isWhole?: boolean;
  linkTo?: LinkTo;
}) {
  const steps = compare(before, after);
  const changes = steps.filter((step) => !isSame(step));
  const wanted = isWhole ? steps : changes;
  const shown = firstOf(wanted);
  const names = namesIn(steps.flatMap(({ after }) => after ?? []));
  return (
    <div className={markdown.text} dir="auto">
      {changes.length === 0 && (
        <Note>
          {before === after
            ? "Nothing is different"
            : "Only empty lines or the numbers of a list are different"}
        </Note>
      )}
      {isWhole
        ? inPlace(shown, after, { linkTo, names })
        : onlyChanges(shown, titlesOf(steps))}
      {shown.length < wanted.length && (
        <p>
          <mark>
            [{count(wanted.length - shown.length, "more paragraph")}, too long
            to show]
          </mark>
        </p>
      )}
    </div>
  );
}
