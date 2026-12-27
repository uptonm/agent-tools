import {
  Badge,
  Card,
  EmptyState,
  Icon,
  TextLink,
} from "@agent-tools/design-kit";
import { pathOfSpec } from "../../../repo-texts/address";
import type { Hit, Listed } from "../../../repo-texts/read";
import { ago } from "../../../server/time";
import { count, markUp } from "../../../texts/hidden";
import { CommitAuthor } from "./author";
import { Found } from "./found";
import { describeSpec, groupsOf, sourceIsOverdue } from "./index-data";
import { badgeOf } from "./marks";
import styles from "./page.module.css";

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
  readonly proposal: boolean;
  readonly now: number;
  readonly hit: Hit | undefined;
  readonly words: string[];
}

function Row({ spec, text, proposal, now, hit, words }: RowDetails) {
  const href = pathOfSpec(spec);
  const { purpose, sections } = text === undefined ? {} : describeSpec(text);
  const { repo, title, changedAt, by } = spec;
  const gone = repo.goneSince !== null;
  const overdue = sourceIsOverdue(repo, now);
  return (
    <>
      <tr className={styles.specRow}>
        <th scope="row" className={styles.specName}>
          <span className={styles.specTitle}>
            <TextLink href={href}>
              <span dir="auto">{markUp(title)}</span>
            </TextLink>
            {badgeOf(spec)}
            {proposal && <Badge tone="warning">Suggestion</Badge>}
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
              "Checked"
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
  proposals,
  now,
  hits,
  words,
  title,
}: {
  specs: readonly Listed[];
  texts: ReadonlyMap<Listed, string | undefined>;
  proposals: ReadonlySet<string>;
  now: number;
  hits: ReadonlyMap<Listed, Hit>;
  words: string[];
  title: string;
}) {
  return (
    <section aria-label={title}>
      <Card
        flush
        title={
          <h2>
            <Icon name="branch" size={16} /> {title}{" "}
            <span>{count(specs.length, "spec")}</span>
          </h2>
        }
        actions={<span className={styles.panelNote}>GitHub sync status</span>}
      >
        {specs.length === 0 ? (
          <EmptyState icon="search" title="No matching specs">
            Try another search or change the source filter.
          </EmptyState>
        ) : (
          <table className={styles.index} aria-label={title}>
            <thead>
              <tr>
                <th scope="col">Spec</th>
                <th scope="col">Sections</th>
                <th scope="col">Last changed</th>
                <th scope="col">Changed by</th>
                <th scope="col">Source</th>
              </tr>
            </thead>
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
                    proposal={proposals.has(spec.place)}
                    now={now}
                    hit={hits.get(spec)}
                    words={words}
                  />
                ))}
              </tbody>
            ))}
          </table>
        )}
      </Card>
    </section>
  );
}
