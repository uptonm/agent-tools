import { Icon, TextLink } from "@agent-tools/design-kit";
import type { Shelf } from "../../../db/repo-texts";
import { TitledCard } from "../../../design/titled-card";
import { pathOfSpec } from "../../../repo-texts/address";
import { type Hit, type Listed, search } from "../../../repo-texts/read";
import { bitsOf, wordsIn } from "../../../texts/find";
import { count, markUp } from "../../../texts/hidden";
import { badgeOf } from "./marks";
import styles from "./page.module.css";

/** Nobody reads further than this. */
const MOST_SPECS = 50;

/** Every section that has all the words, with a link to it. */
export async function Found({
  shelf,
  asked,
  among,
}: {
  shelf: Shelf;
  asked: string;
  among: readonly Listed[];
}) {
  const wanted = new Set(among.map(({ place }) => place));
  const words = wordsIn(asked);
  const hits = (await search(shelf, "owner", asked)).hits.filter(({ file }) =>
    wanted.has(file.place),
  );
  const total = among.filter(({ blob }) => blob !== null).length;
  if (hits.length === 0) {
    return (
      <p className={styles.note}>
        No spec has {words.length > 1 ? "all of these words" : "this word"}.{" "}
        <TextLink href="/specs" inline>
          Show all of them
        </TextLink>
      </p>
    );
  }
  const places = hits.flatMap(({ sections }) => sections).length;
  return (
    <>
      <p className={styles.note}>
        {count(places, "place")} in {hits.length} of {count(total, "spec")}
        {hits.length > MOST_SPECS &&
          `. These are the first ${MOST_SPECS}: add a word to find less.`}
      </p>
      <div className={styles.found}>
        {hits.slice(0, MOST_SPECS).map((hit) => (
          <OneFound key={hit.file.place} hit={hit} words={words} />
        ))}
      </div>
    </>
  );
}

const Marked = ({ text, words }: { text: string; words: string[] }) =>
  bitsOf(text, words).map(({ text, isFound }, index) =>
    isFound ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: parts of a line have no names, and never change places.
      <mark key={index}>{markUp(text)}</mark>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: the same.
      <span key={index}>{markUp(text)}</span>
    ),
  );

function OneFound({
  hit: { file, sections },
  words,
}: {
  hit: Hit;
  words: string[];
}) {
  return (
    <TitledCard
      flush
      title={
        <a href={pathOfSpec(file)} className={styles.title} dir="auto">
          <Icon name="file" size={16} />
          <span className="ls-trunc">{markUp(file.title)}</span>
        </a>
      }
      actions={
        <span className={styles.about}>
          <span className={`${styles.from} ls-muted ls-trunc`}>
            {file.repo.name}
          </span>
          {badgeOf(file)}
        </span>
      }
    >
      {sections.map(({ section, heading, line }) => (
        <a
          key={section}
          href={pathOfSpec(file, section)}
          className={styles.hit}
          dir="auto"
        >
          {heading && (
            <strong>
              <Marked text={heading} words={words} />
            </strong>
          )}
          <span>
            <Marked text={line} words={words} />
          </span>
        </a>
      ))}
    </TitledCard>
  );
}
