import { Badge, EmptyState, Icon, TextLink } from "@agent-tools/design-kit";

import type { Hit, Listed } from "../../../repo-texts/read";
import { ago } from "../../../server/time";
import { count, markUp } from "../../../texts/hidden";
import { CommitAuthor } from "./author";
import { Found } from "./found";
import { describeSpec, groupsOf, sourceIsOverdue } from "./index-data";
import styles from "./page.module.css";
import { acceptedPath } from "./spec-links";

export function DateLabel({ date }: { date: Date }) {
  return (
    <time dateTime={date.toISOString()} title={date.toUTCString()}>
      {ago(date)}
    </time>
  );
}

interface RowDetails {
  readonly spec: Listed;
  readonly text: string | undefined;

  readonly now: number;
  readonly hit: Hit | undefined;
  readonly words: string[];
}

function Row({ spec, text, now, hit, words }: RowDetails) {
  const href = acceptedPath(spec.place);
  const { purpose, sections } = text === undefined ? {} : describeSpec(text);
  const { repo, title } = spec;
  const { changedAt, by } = spec.mark ? { changedAt: null, by: null } : spec;
  const gone = repo.goneSince !== null;
  const overdue = sourceIsOverdue(repo, now);
  return (
    <>
      <tr data-list-row className={styles.specRow}>
        <th scope="row" className={styles.specName}>
          <Icon name="file" size={15} />
          <span data-list-title className={styles.specTitle}>
            <TextLink href={href}>
              <span dir="auto">{markUp(title)}</span>
            </TextLink>
            {gone && <Badge>Saved copy</Badge>}
          </span>
          {purpose && (
            <span className={styles.purpose} dir="auto">
              {markUp(purpose)}
            </span>
          )}
        </th>
        <td className={styles.sectionCount}>
          {sections !== undefined && (
            <>
              {sections}
              <span className={styles.mobileSections}>
                {sections === 1 ? " section" : " sections"}
              </span>
            </>
          )}
        </td>
        <td className={styles.changed}>
          {changedAt && <DateLabel date={changedAt} />}
        </td>
        <td className={styles.changedBy}>{by && <CommitAuthor by={by} />}</td>
        <td className={styles.source}>
          {!gone &&
            (overdue ? (
              <Badge tone="warning" icon="clock">
                Overdue
              </Badge>
            ) : (
              <span className="ls-sr">Checked</span>
            ))}
          {!gone && overdue && repo.readAt && <DateLabel date={repo.readAt} />}
        </td>
      </tr>
      {hit && (
        <tr className={styles.hitRow}>
          <td colSpan={5}>
            <Found hit={hit} words={words} />
          </td>
        </tr>
      )}
    </>
  );
}

export function SpecIndex({
  specs,
  texts,

  now,
  hits,
  words,
  title,
}: {
  specs: readonly Listed[];
  texts: ReadonlyMap<Listed, string | undefined>;

  now: number;
  hits: ReadonlyMap<Listed, Hit>;
  words: string[];
  title: string;
}) {
  return (
    <section aria-label={title}>
      <h2 className={title === "Accepted specs" ? "ls-sr" : styles.branch}>
        <Icon name="branch" size={16} /> {title}{" "}
        <span className="ls-sr">{count(specs.length, "spec")}</span>
      </h2>
      {specs.length === 0 ? (
        <EmptyState icon="search" title="No matching accepted specs">
          Try another search or change the source filter.
        </EmptyState>
      ) : (
        <table className={styles.index} aria-label={title}>
          {groupsOf(specs).map(({ title, icon, files }) => (
            <tbody key={title}>
              <tr className={styles.group}>
                <th scope="rowgroup" colSpan={5}>
                  <div className={styles.groupLabel}>
                    <Icon name={icon} size={14} /> {title}{" "}
                    <span>{files.length}</span>
                  </div>
                </th>
              </tr>
              {files.map((spec) => (
                <Row
                  key={spec.place}
                  spec={spec}
                  text={texts.get(spec)}
                  now={now}
                  hit={hits.get(spec)}
                  words={words}
                />
              ))}
            </tbody>
          ))}
        </table>
      )}
    </section>
  );
}
