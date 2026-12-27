import { Icon, TextLink } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import {
  type LookedUp,
  UNREADABLE,
  type Unreadable,
} from "../../../decisions/look";
import type { Listed } from "../../../repo-texts/read";
import { isStartingSpec, type Waiting } from "../../../repo-texts/waiting";
import type { SuggestionDetails } from "../../../suggestions/suggestions";
import { markUp } from "../../../texts/hidden";
import { FromAgent } from "../../agent-place";
import { AcceptAll } from "./accept-all";
import { CommitAuthor } from "./author";
import styles from "./page.module.css";
import { byReviewTime } from "./review-queue";
import { DateLabel } from "./spec-index";
import { changePath, lineCounts, proposalPath } from "./spec-links";

type Suggestion = LookedUp | Unreadable;

import { specOf } from "./linked-review";

export { specOf } from "./linked-review";

type Counts = ReturnType<typeof lineCounts>;
export function Totals({ counts }: { counts: Counts[] }) {
  if (!counts.length || counts.some((value) => !value))
    return <span>Unavailable</span>;
  return counts.map(
    (value, i) =>
      value && (
        <span
          className={styles.totals}
          role="img"
          aria-label={`${counts.length > 1 ? `Option ${i + 1}, ` : ""}${value.added} lines added, ${value.removed} lines removed`}
          // biome-ignore lint/suspicious/noArrayIndexKey: the options are numbered in decision order.
          key={`${i}-${value.added}-${value.removed}`}
        >
          {counts.length > 1 && `Option ${i + 1} `}
          <span>+{value.added}</span> <span>−{value.removed}</span>
        </span>
      ),
  );
}

interface Entry {
  id: string;
  href: string;
  title: string;
  operation: string;
  source: string;
  state: string;
  area?: string | undefined;
  counts: Counts[];
  at: Date | null;
  author: ReactNode;
  note?: string | undefined;
}
export function DecisionQueue({
  waiting,
  suggestions,
  all,
  areas,
  accepted,
  repoTexts,

  filtered,
}: {
  waiting: readonly Waiting[];
  suggestions: readonly Suggestion[];
  all: readonly Listed[];
  areas: Map<string, string>;
  accepted: Map<string, string | undefined>;
  repoTexts: Map<Listed, string | undefined>;

  filtered: boolean;
}) {
  const entries: Entry[] = waiting.map(({ spec, problem }) => ({
    id: spec.place,
    href: changePath(spec),
    title: spec.title,
    area: areas.get(spec.place),
    source: "GitHub",
    state: problem ? "Check required" : "Pending",
    operation:
      spec.mark === "new"
        ? "Add"
        : spec.mark === "deleted"
          ? "Delete"
          : "Update",
    counts: [
      lineCounts(
        spec.mark === "new" ? "" : accepted.get(spec.place),
        spec.mark === "deleted" ? "" : repoTexts.get(spec),
      ),
    ],
    at: spec.changedAt,
    author: spec.by && <CommitAuthor by={spec.by} />,
    note: problem,
  }));
  for (const decision of suggestions) {
    const shown = decision.isUnreadable ? undefined : decision.shown;
    const details = shown?.details as SuggestionDetails | undefined;
    const place = specOf(decision);
    const spec = all.find((item) => item.place === place);
    entries.push({
      id: decision.id,
      href: proposalPath(decision.id),
      title:
        spec?.title ??
        shown?.title ??
        (decision.isUnreadable ? UNREADABLE : decision.title),
      area: areas.get(place ?? ""),
      source: "Agent",
      state: shown ? "Pending" : "Unavailable",
      operation: details
        ? spec?.blob
          ? "Update"
          : details.before
            ? "Update"
            : "Add"
        : "Unknown",
      counts:
        details?.suggestions.map(({ after }) =>
          lineCounts(details.before, after),
        ) ?? [],
      at: decision.createdAt,
      author: shown?.from && (
        <FromAgent name={shown.from.name} place={shown.from.returnsTo} />
      ),
      note: shown?.line,
    });
  }
  entries.sort(byReviewTime);
  const byRepo = Map.groupBy(waiting, ({ spec }) => spec.repoId);
  const withApprovals = new Set(
    all
      .filter(({ approvedBlob }) => approvedBlob !== null)
      .map(({ repoId }) => repoId),
  );
  return (
    <section
      aria-label="Proposed changes"
      className={styles.queue}
      data-waiting={entries.length > 0}
    >
      {entries.length > 0 ? (
        <ul className={styles.decisions}>
          {entries.map(
            ({
              id,
              href,
              title,
              area,
              operation,
              source,
              state,
              counts,
              author,
              note,
              at,
            }) => (
              <li key={id} data-list-row>
                <Icon name="file" size={16} />
                <div data-list-title className={styles.decisionTitle}>
                  <TextLink href={href}>
                    <span dir="auto">{markUp(title)}</span>
                  </TextLink>
                  <div className={styles.context} data-change-context>
                    {area && <span>{markUp(area)}</span>}
                    {at && <DateLabel date={at} />}
                  </div>
                  {note && <div>{note}</div>}
                </div>
                <div className={styles.decisionMeta}>
                  {source}
                  {author && <div>{author}</div>}
                </div>
                <span className={styles.operation} data-operation={operation}>
                  {operation}
                </span>
                <div className={styles.delta}>
                  <Totals counts={counts} />
                </div>
                <span
                  className={styles.state}
                  data-pending={state === "Pending"}
                >
                  <span className="ls-sr">State </span>
                  {state}
                </span>
              </li>
            ),
          )}
        </ul>
      ) : (
        <p className={styles.queueClear}>
          <Icon name="check" size={15} />{" "}
          {filtered ? "No matching changes." : "No changes waiting for review."}
        </p>
      )}
      {[...byRepo].map(([id, inRepo]) => {
        if (
          withApprovals.has(id) ||
          all.some(
            (file) =>
              file.repoId === id &&
              file.mark &&
              !inRepo.some(({ spec }) => spec.place === file.place),
          )
        )
          return null;
        const initial = inRepo.filter(({ spec }) => isStartingSpec(spec));
        const ready = initial.filter(({ problem }) => !problem);
        const first = ready[0];
        if (!first) return null;
        return (
          <div key={id} className={styles.initial}>
            <AcceptAll
              repo={first.spec.repo.name}
              seen={ready.map(({ spec: { place, blob } }) => ({
                place,
                blob,
              }))}
              others={inRepo.length - ready.length}
            />
          </div>
        );
      })}
    </section>
  );
}
