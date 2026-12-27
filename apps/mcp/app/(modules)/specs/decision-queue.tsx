import { Button, Card, Icon, TextLink } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import {
  type LookedUp,
  UNREADABLE,
  type Unreadable,
} from "../../../decisions/look";
import { pathOfSpec } from "../../../repo-texts/address";
import type { Listed } from "../../../repo-texts/read";
import type { Waiting } from "../../../repo-texts/waiting";
import { count, markUp } from "../../../texts/hidden";
import { FromAgent } from "../../agent-place";
import { AcceptAll } from "./accept-all";
import { CommitAuthor } from "./author";
import styles from "./page.module.css";
import { DateLabel } from "./spec-index";

type Suggestion = LookedUp | Unreadable;

export function specOf(decision: Suggestion) {
  if (decision.isUnreadable) return undefined;
  const details = decision.shown?.details;
  return details &&
    typeof details === "object" &&
    "place" in details &&
    typeof details.place === "string"
    ? details.place
    : undefined;
}

const CHANGES = {
  new: "Added in GitHub",
  changed: "Changed in GitHub",
  deleted: "Deleted in GitHub",
};

interface Entry {
  id: string;
  href: string;
  title: string;
  kind: string;
  at: Date | null;
  author: ReactNode;
  note: string | undefined;
}

function outOf({ spec, places, problem }: Waiting): Entry {
  return {
    id: spec.place,
    href: pathOfSpec(spec),
    title: spec.title,
    kind: spec.mark ? CHANGES[spec.mark] : "GitHub change",
    at: spec.changedAt,
    author: spec.by && <CommitAuthor by={spec.by} />,
    note:
      problem ??
      (places === undefined
        ? spec.repo.name
        : places === 0
          ? "No words changed"
          : `${count(places, "place")} changed`),
  };
}

function suggested(decision: Suggestion): Entry {
  const shown = decision.isUnreadable ? undefined : decision.shown;
  const from = shown?.from;
  return {
    id: decision.id,
    href: `/approvals/${decision.id}`,
    title: decision.isUnreadable
      ? UNREADABLE
      : (shown?.title ?? decision.title),
    kind: "Suggestion",
    at: decision.createdAt,
    author: from && <FromAgent name={from.name} place={from.returnsTo} />,
    note: shown?.line ?? (!shown ? "Can't be shown right now" : undefined),
  };
}

export function DecisionQueue({
  waiting,
  suggestions,
  all,
}: {
  waiting: readonly Waiting[];
  suggestions: readonly Suggestion[];
  all: readonly Listed[];
}) {
  const entries = [...waiting.map(outOf), ...suggestions.map(suggested)].sort(
    (a, b) => Number(b.at) - Number(a.at),
  );
  const byRepo = Map.groupBy(waiting, ({ spec }) => spec.repoId);
  const withApprovals = new Set(
    all
      .filter(({ approvedBlob }) => approvedBlob !== null)
      .map(({ repoId }) => repoId),
  );
  return (
    <section
      aria-label="Needs a decision"
      className={styles.queue}
      data-waiting={entries.length > 0}
    >
      <Card
        flush
        title={
          <h2>
            <Icon name="inbox" size={16} /> Needs a decision{" "}
            <span>{entries.length}</span>
          </h2>
        }
        actions={<span className={styles.panelNote}>Spec changes</span>}
      >
        {entries.length > 0 ? (
          <ul className={styles.decisions}>
            {entries.map(({ id, href, title, kind, at, author, note }) => (
              <li key={id}>
                <div className={styles.decisionTitle}>
                  <TextLink href={href}>
                    <span dir="auto">{markUp(title)}</span>
                  </TextLink>
                  <div>
                    {kind}
                    {at && (
                      <>
                        {" "}
                        · <DateLabel date={at} />
                      </>
                    )}
                  </div>
                </div>
                <div className={styles.decisionMeta}>
                  {author && <div>{author}</div>}
                  {note && <div>{note}</div>}
                </div>
                <Button
                  href={href}
                  size="md"
                  iconEnd="chevron-right"
                  aria-label={`Review ${title}`}
                >
                  Review
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.queueClear}>
            <Icon name="check" size={15} /> No spec changes waiting for a
            decision.
          </p>
        )}
        {[...byRepo].map(([id, inRepo]) => {
          if (withApprovals.has(id)) return null;
          const initial = inRepo.filter(
            ({ spec }) => spec.blob !== null && spec.firstBlob === spec.blob,
          );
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
      </Card>
    </section>
  );
}
