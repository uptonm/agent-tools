import {
  Badge,
  Card,
  Icon,
  InlineAlert,
  TextLink,
} from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { Page, SidePanel } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { pathOfSpec } from "../../../../repo-texts/address";
import type { Listed, Opened } from "../../../../repo-texts/read";
import type { SpecReview } from "../../../../repo-texts/review";
import { placesIn } from "../../../../repo-texts/waiting";
import { shortDayOf } from "../../../../server/time";
import { compare, type Difference, isSame } from "../../../../texts/compare";
import { count, markUp } from "../../../../texts/hidden";
import { Markdown } from "../../../../texts/markdown";
import { wordsOf } from "../../../../texts/paragraphs";
import { githubPageOf, onGithub } from "../address";
import { CommitAuthor } from "../author";
import { Totals } from "../decision-queue";
import type { FeedbackTarget } from "../feedback";
import { FileComparison } from "../file-comparison";
import { afterReview, type reviewQueue } from "../review-queue";
import { acceptedPath, lineCounts } from "../spec-links";
import { Decide } from "./decide";
import styles from "./review.module.css";

/** For a new one: another one in its repo with exactly this text, which the owner approved. Mostly it's where this one was before. */
const twinOf = ({ mark, repoId, blob }: Opened, all: readonly Listed[]) =>
  mark === "new"
    ? all.find((one) => one.repoId === repoId && one.approvedBlob === blob)
    : undefined;

export function SameText({
  spec,
  all,
}: {
  spec: Opened;
  all: readonly Listed[];
}) {
  const twin = twinOf(spec, all);
  return (
    <>
      {" "}
      {twin && (
        <InlineAlert tone="info">
          It has the same text as <span dir="auto">{markUp(twin.path)}</span>,
          which you approved.
        </InlineAlert>
      )}
    </>
  );
}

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
  target,
}: {
  target?: FeedbackTarget;
  details: SpecReview;
  diff: Difference | undefined;
}) {
  if (target && diff) {
    return (
      <section className={styles.diff} aria-label="Diff">
        <AffectedSections difference={diff} />
        <FileComparison
          difference={diff}
          target={target}
          source={
            details.mark !== "deleted" && (
              <TextLink
                href={githubPageOf(
                  { name: details.repo, branch: details.branch },
                  { path: details.path, blob: "" },
                )}
                external
              >
                On GitHub
              </TextLink>
            )
          }
        />
      </section>
    );
  }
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
              {details.mark !== "new" && <span>− Previously accepted</span>}{" "}
              {details.mark !== "deleted" && <span>+ On GitHub</span>}
            </span>
          )
        }
      >
        {diff ? (
          <>
            <AffectedSections difference={diff} />
            <FileComparison difference={diff} target={target} />
          </>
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
  const changes = lineCounts(details.before, details.after);
  return (
    <>
      <PageHeader
        title="Review change"
        parents={[{ label: "Specs", href: "/specs", icon: "file" }]}
      />
      <Page isWide>
        <div className={styles.review} data-flat-workspace>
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
              {changes && <Totals counts={[changes]} />}
              {spec.approvedBlob !== null && (
                <TextLink href={acceptedPath(place)}>Accepted spec</TextLink>
              )}
              <TextLink href="#your-decision">Your decision ↓</TextLink>
            </div>
          </header>
          {children}
          <div className={styles.layout}>
            <div className={styles.document}>
              <ReviewContext details={details} />
              <ReviewDiff
                details={details}
                diff={diff}
                target={{ place, version, baseline: "accepted" }}
              />
            </div>
            <SidePanel title="Review">
              <div className={styles.rail}>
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
              </div>
            </SidePanel>
          </div>
        </div>
      </Page>
    </>
  );
}

/** Use only section names from the accepted copy. A newly inserted heading
 * belongs in the diff, never in the trusted outline. */
export function AffectedSections({ difference }: { difference: Difference }) {
  const names = new Map<string, string>();
  const anchored = new Map<string, string>();
  const changed = new Set<string>();
  for (const { before, after } of difference.steps) {
    if (before?.part?.id !== undefined) {
      names.set(before.section, wordsOf(before.part));
      if (after?.part?.id !== undefined)
        anchored.set(after.section, before.section);
    }
  }
  for (const step of difference.steps) {
    if (isSame(step)) continue;
    const id = step.before?.section ?? anchored.get(step.after?.section ?? "");
    changed.add(id === undefined ? "new-section" : id);
  }
  if (!difference.before || !changed.size) return null;
  return (
    <div className={styles.affected}>
      <strong>Affected sections</strong>
      <ul>
        {[...changed].map((id) => (
          <li key={id} dir="auto">
            {markUp(
              names.get(id) ??
                (id === "new-section" ? "New material" : "Introduction"),
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
