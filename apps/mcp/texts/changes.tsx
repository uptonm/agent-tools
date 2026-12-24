import { Fragment, type ReactNode } from "react";
import type { LinkTo, Page } from "./addresses";
import styles from "./changes.module.css";
import { type Difference, isSame, type Piece, type Step } from "./compare";
import { codesOf, count, markUp } from "./hidden";
import { lookAlikesIn } from "./look-alikes";
import { Names, namesIn, showParagraphs } from "./markdown";
import markdown from "./markdown.module.css";
import { type Paragraph, type Part, wordsOf } from "./paragraphs";

/** Words that stay are cut in the middle when they're longer than this. */
const STAYS = 600;
/** What's left of them at each end. */
const END = 200;

const Note = ({ children }: { children: ReactNode }) => (
  <p className={markdown.note}>{children}</p>
);

/** As it's written, with everything named that a reader can't see or takes for something else. */
function show(text: string, isEnglish: boolean): ReactNode[] {
  const nodes: ReactNode[] = [];
  let start = 0;
  for (const { letters, end } of lookAlikesIn(text, isEnglish)) {
    const many = Array.from(letters).length;
    nodes.push(
      markUp(text.slice(start, end)),
      <mark key={`letters ${end}`}>
        [{count(many, "look-alike letter")}: {codesOf(letters)}]
      </mark>,
    );
    start = end;
  }
  nodes.push(markUp(text.slice(start)));
  return nodes;
}

function PieceOf({
  piece,
  isWhole,
  isEnglish,
}: {
  piece: Piece;
  isWhole?: boolean;
  isEnglish: boolean;
}) {
  // Two ways to end a line are only different where that's the change. A new
  // block of code doesn't say which one it has: a suggestion always takes the text's.
  const { isChanged } = piece;
  if (isChanged) {
    return <span className={styles.word}>{show(piece.text, isEnglish)}</span>;
  }
  const text = piece.text.replaceAll("\r\n", "\n");
  if (isWhole || text.length <= STAYS) return show(text, isEnglish);
  return (
    <>
      {show(text.slice(0, END), isEnglish)}
      <span className={markdown.note}>
        {` [${count(text.length - 2 * END, "more character")} that stay the same] `}
      </span>
      {show(text.slice(-END), isEnglish)}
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
  const isEnglish = pieces.some(({ text }) => /[a-z]/i.test(text));
  return (
    <Tag className={styles.version}>
      <span aria-hidden="true">{isNew ? "+" : "−"}</span>
      <span className="ls-sr">{isNew ? "Comes: " : "Goes: "}</span>
      <span className={styles.text} dir="auto">
        {pieces.map((piece, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: pieces have no names, and never change places.
          <PieceOf key={index} {...{ piece, isWhole, isEnglish }} />
        ))}
      </span>
    </Tag>
  );
}

const all = ({ text }: Paragraph): Piece[] => [{ text, isChanged: false }];

function Change({ step, isWhole }: { step: Step; isWhole?: boolean }) {
  const { before, after, words } = step;
  const isOnlyBreaks =
    words && ![...words.goes, ...words.comes].some((piece) => piece.isChanged);
  return (
    <div className={styles.change}>
      {isOnlyBreaks && <Note>Only line breaks are different</Note>}
      {before && !isOnlyBreaks && (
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

const isHeading = ({ before, after }: Step) =>
  (after ?? before)?.part?.id !== undefined;

const headingIn = (paragraph: Paragraph | undefined) =>
  paragraph?.part?.id === undefined ? undefined : paragraph.part;

/**
 * The heading that each change is under, as the old text has it. A new one may
 * be made to look like the page's own words, so it only stands in the change of
 * the heading itself.
 */
function headingsOf(steps: readonly Step[]) {
  const old = new Map<string, Part>();
  /** By the section's name in the new text, if the old one has that heading too. */
  const now = new Map<string, Part>();
  for (const { before, after } of steps) {
    const heading = headingIn(before);
    if (!before || !heading) continue;
    old.set(before.section, heading);
    if (after && headingIn(after)) now.set(after.section, heading);
  }
  return ({ before, after }: Step) =>
    before ? old.get(before.section) : now.get(after?.section ?? "");
}

function onlyChanges(
  shown: readonly Step[],
  headingOf: (step: Step) => Part | undefined,
) {
  let last: Part | undefined;
  return shown.map((step, index) => {
    const heading = headingOf(step);
    const isOther = heading !== last;
    last = heading;
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: changes have no names, and never change places.
      <div key={index}>
        {isOther && heading && !isHeading(step) && (
          <h3 className={styles.section} dir="auto">
            {markUp(wordsOf(heading))}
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
    if (same.length > 0) nodes.push(showParagraphs(text, same, page));
    same = [];
  };
  for (const [index, step] of steps.entries()) {
    if (isSame(step)) {
      if (step.after) same.push(step.after);
      continue;
    }
    showSame();
    nodes.push(
      <Fragment key={`change ${index}`}>
        {step.after && <Names of={step.after} />}
        <Change step={step} isWhole />
      </Fragment>,
    );
  }
  showSame();
  return nodes;
}

/**
 * What goes and what comes between two versions of a text, by paragraph, with
 * the changed words marked. A changed paragraph is shown as it's written,
 * because that's what is saved. `compare` says whether anything is missing.
 */
export function Changes({
  difference,
  linkTo,
}: {
  difference: Difference;
  linkTo?: LinkTo;
}) {
  const { before, after, steps, shown, isWhole, missing } = difference;
  const names = namesIn(steps.flatMap(({ after }) => after ?? []));
  return (
    <div className={markdown.text} dir="auto">
      {steps.every(isSame) && (
        <Note>
          {before === after
            ? "Nothing is different"
            : "Only empty lines or the ends of lines are different"}
        </Note>
      )}
      {isWhole
        ? inPlace(shown, after, { linkTo, names })
        : onlyChanges(shown, headingsOf(steps))}
      {missing > 0 && (
        <p>
          <mark>[{count(missing, "more paragraph")}, too long to show]</mark>
        </p>
      )}
    </div>
  );
}
