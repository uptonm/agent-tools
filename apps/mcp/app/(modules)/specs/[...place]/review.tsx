import {
  Badge,
  Card,
  Icon,
  InlineAlert,
  PageHeader,
  TextLink,
} from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { Page } from "../../../../design/page";
import { pathOfSpec } from "../../../../repo-texts/address";
import type { Opened } from "../../../../repo-texts/read";
import type { SpecReview } from "../../../../repo-texts/review";
import { placesIn } from "../../../../repo-texts/waiting";
import { shortDayOf } from "../../../../server/time";
import { Changes } from "../../../../texts/changes";
import { compare, type Difference, isSame } from "../../../../texts/compare";
import { count, markUp } from "../../../../texts/hidden";
import { Markdown } from "../../../../texts/markdown";
import { githubPageOf, onGithub } from "../address";
import { CommitAuthor } from "../author";
import { afterReview, type reviewQueue } from "../review-queue";
import { Decide } from "./decide";
import styles from "./review.module.css";

export function ReviewContext({ details }: { details: SpecReview }) {
  return (
    <dl className={styles.impact}>
      <div>
        <dt>Why this needs review</dt>
        <dd>{details.reason}</dd>
      </div>
      <div>
        <dt>Risk</dt>
        <dd>{details.risk}</dd>
      </div>
    </dl>
  );
}

export const diffOf = ({ before, after }: SpecReview) =>
  before !== undefined && after !== undefined
    ? compare(before, after)
    : undefined;

export function ReviewDiff({
  details,
  diff,
}: {
  details: SpecReview;
  diff: Difference | undefined;
}) {
  const places = diff && placesIn(diff);
  return (
    <section className={styles.diff} aria-label="Diff">
      <Card
        title={
          <h2>
            <Icon name="file" size={16} /> Diff{" "}
            {places !== undefined && <small>{count(places, "change")}</small>}
          </h2>
        }
        actions={
          diff && (
            <span className={styles.key}>
              <span>− Previously accepted</span> <span>+ On GitHub</span>
            </span>
          )
        }
      >
        {diff ? (
          <Changes difference={diff} />
        ) : (
          <>
            <InlineAlert tone="warning">
              The full diff can’t be shown.
            </InlineAlert>
            <Markdown text={details.after ?? details.before ?? ""} />
          </>
        )}
      </Card>
    </section>
  );
}

export function ReviewSource({ details }: { details: SpecReview }) {
  const { repo, path, commit, by, changedAt } = details;
  return (
    <div className={styles.meta}>
      <span>{repo}</span>
      <TextLink
        href={githubPageOf(
          { name: repo, branch: details.branch },
          { path, blob: details.mark === "deleted" ? null : "" },
        )}
        external
      >
        <code dir="auto">{markUp(path)}</code>
      </TextLink>
      {by && <CommitAuthor by={by} />}
      {changedAt && (
        <time dateTime={changedAt}>{shortDayOf(new Date(changedAt))}</time>
      )}
      {commit && (
        <TextLink href={onGithub(`${repo}/commit/${commit}`)} external>
          Commit
        </TextLink>
      )}
    </div>
  );
}

export function Review({
  spec,
  name,
  details,
  version,
  queue,
  children,
}: {
  spec: Opened;
  name: string;
  details: SpecReview;
  version: string;
  queue: Awaited<ReturnType<typeof reviewQueue>>;
  children: ReactNode;
}) {
  const { repo, place } = spec;
  const diff = diffOf(details);
  const next = afterReview(queue, place);
  const position = queue.findIndex((each) => each.id === place) + 1;
  const canAccept = Boolean(diff && diff.missing === 0);
  const canPutBack = spec.approved !== undefined && !repo.isArchived;
  const changes = diff?.steps.filter((step) => !isSame(step));
  return (
    <>
      <div className={styles.bar}>
        <PageHeader breadcrumb={<TextLink href="/specs">← Specs</TextLink>} />
      </div>
      <Page isWide>
        <div className={styles.review}>
          <header>
            <div className={styles.kicker}>
              <Badge tone="warning">
                {spec.mark === "new"
                  ? "New in GitHub"
                  : spec.mark === "deleted"
                    ? "Deleted in GitHub"
                    : "Changed in GitHub"}
              </Badge>
              {position > 0 && (
                <span>
                  {position} of {queue.length} pending
                </span>
              )}
            </div>
            <h1 className="ls-h1" dir="auto">
              {markUp(name)}
            </h1>
            <div className={styles.strip}>
              <ReviewSource details={details} />
              {changes && (
                <span className={styles.stats}>
                  <span className="ls-sr">Changed paragraphs</span>
                  <span>+{changes.filter(({ after }) => after).length}</span>{" "}
                  <span>−{changes.filter(({ before }) => before).length}</span>
                </span>
              )}
              <TextLink href="#your-decision">Your decision ↓</TextLink>
            </div>
          </header>
          {children}
          <div className={styles.layout}>
            <div className={styles.document}>
              <ReviewContext details={details} />
              <ReviewDiff details={details} diff={diff} />
            </div>
            <aside className={styles.rail}>
              <section
                id="your-decision"
                className={styles.decision}
                aria-labelledby="decision-heading"
              >
                <Card
                  title={
                    <h2 id="decision-heading">
                      <Icon name="checklist" size={17} /> Your decision
                    </h2>
                  }
                >
                  <p>
                    <strong>Recommendation</strong> {details.recommendation}
                  </p>
                  {canPutBack && (
                    <p className={styles.note}>
                      Put it back restores the previously accepted text on
                      GitHub.
                    </p>
                  )}
                  <Decide
                    key={version}
                    place={place}
                    blob={spec.blob ?? ""}
                    version={version}
                    canPutBack={canPutBack}
                    canAccept={canAccept}
                    next={queue[position]?.href ?? "/specs"}
                  />
                </Card>
              </section>
              <Card title={<h2>Current on {repo.branch}</h2>}>
                {spec.text !== undefined && (
                  <TextLink href={pathOfSpec(spec)}>Read spec</TextLink>
                )}
                {spec.blob === null && <p>This file was deleted.</p>}
                {spec.blob !== null && spec.text === undefined && (
                  <p>Open the file on GitHub to read it.</p>
                )}
                {next && (
                  <div className={styles.next}>
                    <strong>Next in review</strong>
                    <p dir="auto">{markUp(next.title)}</p>
                  </div>
                )}
              </Card>
            </aside>
          </div>
        </div>
      </Page>
    </>
  );
}
