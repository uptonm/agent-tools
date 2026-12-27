import { TextLink } from "@agent-tools/design-kit";
import { pathOfSpec } from "../../../repo-texts/address";
import type { Hit } from "../../../repo-texts/read";
import { bitsOf } from "../../../texts/find";
import { markUp } from "../../../texts/hidden";
import styles from "./page.module.css";

const Marked = ({ text, words }: { text: string; words: string[] }) =>
  bitsOf(text, words).map(({ text, isFound }, index) =>
    isFound ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: parts of a line have no names and never change places.
      <mark key={index}>{markUp(text)}</mark>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: the same.
      <span key={index}>{markUp(text)}</span>
    ),
  );

/** Search links open the matching section directly. */
export function Found({
  hit: { file, sections },
  words,
}: {
  hit: Hit;
  words: string[];
}) {
  return (
    <ul className={styles.hits}>
      {sections.map(({ section, heading, line }) => (
        <li key={section}>
          <TextLink href={pathOfSpec(file, section)}>
            {heading && (
              <strong>
                <Marked text={heading} words={words} />
              </strong>
            )}
            <span>
              <Marked text={line} words={words} />
            </span>
          </TextLink>
        </li>
      ))}
    </ul>
  );
}
