import { type Paragraph, paragraphsOf, wordsOf } from "./paragraphs";

/** A heading with everything up to the next one. */
export interface Section {
  /** What its link ends with, after "#". Empty for what's before the first heading. */
  readonly id: string;
  /** The heading's words. Somebody else's, so show them with `markUp`. */
  readonly title: string;
  /** 1 to 6, as in the text. 0 before the first heading. */
  readonly level: number;
  /** As it's written, with the heading. All sections in a row are the whole text. */
  readonly text: string;
}

const headingOf = ({ part }: Paragraph) =>
  part?.token.type === "heading_open" ? part : undefined;

/** Splits a text at its headings. One inside a quote or a list doesn't count. */
export function sectionsOf(
  text: string,
  paragraphs = paragraphsOf(text),
): Section[] {
  const starts = paragraphs.filter(headingOf);
  const before = text.slice(0, starts[0]?.start);
  const sections = starts.map((paragraph, index): Section => {
    const heading = headingOf(paragraph);
    return {
      id: paragraph.section,
      title: heading ? wordsOf(heading) : "",
      level: Number(heading?.token.tag.slice(1)),
      text: text.slice(paragraph.start, starts[index + 1]?.start),
    };
  });
  if (!before.trim() && sections[0]) {
    const [first, ...others] = sections;
    return [{ ...first, text: before + first.text }, ...others];
  }
  return [{ id: "", title: "", level: 0, text: before }, ...sections];
}
