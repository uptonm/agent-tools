import { Badge, Button, Icon, TextLink } from "@agent-tools/design-kit";
import { type ReactNode, Suspense } from "react";
import { SPECS } from "../../../../db/repo-texts";
import { listWaiting } from "../../../../decisions/look";
import { Page, SidePanel } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { pathOfSpec } from "../../../../repo-texts/address";
import type { Listed, Opened } from "../../../../repo-texts/read";
import { shortDayOf } from "../../../../server/time";
import { count, markUp } from "../../../../texts/hidden";
import { Markdown } from "../../../../texts/markdown";
import { FromAgent } from "../../../agent-place";
import { Name } from "../../../untrusted";
import { githubPageOf, onGithub, reviewOfSpec } from "../address";
import { CommitAuthor } from "../author";
import { specOf } from "../decision-queue";
import { sourceIsOverdue } from "../index-data";
import { badgeOf } from "../marks";
import { acceptedPath, changePath, proposalPath } from "../spec-links";
import { Contents, Where } from "./contents";
import styles from "./reader.module.css";
import { ReaderBody } from "./reader-body";
import { historyOf, readerData } from "./reader-data";

const HISTORY_ID = "spec-history";

type History = NonNullable<Awaited<ReturnType<typeof historyOf>>>;
type Revision = History[number];

export function SpecReader({
  accepted = false,
  spec,
  userId,
  all,
  name,
  children,
}: {
  spec: Opened;
  userId: string;
  all: readonly Listed[];
  name: string;
  children: ReactNode;
  accepted?: boolean;
}) {
  const text = spec.text ?? spec.approved ?? "";
  const { area, bodyStart, hasCode, headings, linkTo, related } = readerData(
    spec,
    all,
    name,
    accepted,
  );
  const hasHistory = Boolean(
    !accepted && spec.repo.commit && !spec.repo.goneSince,
  );
  const history = hasHistory ? historyOf(userId, spec) : Promise.resolve([]);
  const historyTitle = `History on ${spec.repo.branch}`;
  const contents = [
    ...headings.map(({ id, title }) => ({ id, title: markUp(title) })),
    ...(hasHistory ? [{ id: HISTORY_ID, title: historyTitle }] : []),
  ];
  return (
    <>
      <PageHeader
        title={spec.approvedHeading ?? "Spec"}
        parents={[{ label: "Specs", href: "/specs", icon: "file" }]}
      />
      <Page isWide>
        <div className={styles.reader}>
          {contents.length > 0 && <Where headings={contents} reader />}
          {children}
          <Suspense>
            <Pending spec={spec} userId={userId} accepted={accepted} />
          </Suspense>
          <header>
            <p className={styles.eyeline}>
              {accepted && <Badge>Accepted</Badge>}
              <Icon name={area?.icon ?? "file"} size={14} />{" "}
              {spec.repo.name === "uptonm/agent-tools" && area
                ? area.title
                : spec.repo.name}
            </p>
            {bodyStart ? (
              <Markdown
                text={text}
                until={bodyStart}
                linkTo={linkTo}
                className={styles.intro}
              />
            ) : (
              <h1 className="ls-h1" dir="auto">
                {markUp(name)}
              </h1>
            )}
            {accepted ? (
              <p className={styles.eyeline}>
                <code>{markUp(spec.path)}</code>
                {spec.blob && (
                  <TextLink href={pathOfSpec(spec)}>
                    GitHub copy and history
                  </TextLink>
                )}
              </p>
            ) : (
              <details className={styles.source}>
                <summary>
                  Source and history · {count(headings.length, "section")}
                </summary>
                <Metadata spec={spec} sections={headings.length} />
                {hasHistory && (
                  <TextLink href={`#${HISTORY_ID}`}>See history</TextLink>
                )}
              </details>
            )}
          </header>
          <div className={styles.layout}>
            <ReaderBody hasCode={hasCode}>
              <Markdown
                text={text}
                from={bodyStart}
                linkTo={linkTo}
                className={styles.document}
              />
              {hasHistory && (
                <section id={HISTORY_ID} className={styles.history}>
                  <h2>{historyTitle}</h2>
                  <Suspense fallback={<p>Loading history…</p>}>
                    <Revisions history={history} repo={spec.repo.name} />
                  </Suspense>
                  <TextLink
                    href={onGithub(
                      `${spec.repo.name}/commits/${spec.repo.branch}/${spec.path}`,
                    )}
                    external
                  >
                    Full history on GitHub
                  </TextLink>
                </section>
              )}
            </ReaderBody>
            {(contents.length > 0 || related.length > 0) && (
              <SidePanel title="Spec details">
                <div className={styles.rail}>
                  {contents.length > 0 && (
                    <Contents headings={contents} reader />
                  )}
                  {related.length > 0 && (
                    <Related specs={related} accepted={accepted} />
                  )}
                  {hasHistory && (
                    <Suspense>
                      <Recent
                        history={history}
                        repo={spec.repo.name}
                        branch={spec.repo.branch}
                      />
                    </Suspense>
                  )}
                </div>
              </SidePanel>
            )}
          </div>
        </div>
      </Page>
    </>
  );
}

const DateOf = ({ date }: { date: Date }) => (
  <time dateTime={date.toISOString()} title={date.toUTCString()}>
    {shortDayOf(date)}
  </time>
);

function Metadata({ spec, sections }: { spec: Opened; sections: number }) {
  const { repo, by, changedAt } = spec;
  const checked = repo.readAt;
  return (
    <div className={styles.metadata}>
      <TextLink href={githubPageOf(repo, spec)} external>
        <code dir="auto">{markUp(spec.path)}</code>
      </TextLink>
      <span>
        {repo.goneSince ? (
          "Saved copy"
        ) : (
          <>
            On <bdi>{repo.branch}</bdi>
          </>
        )}
      </span>
      {(changedAt || by) && (
        <span className={styles.changed}>
          {changedAt && (
            <>
              Changed <DateOf date={changedAt} />
            </>
          )}
          {changedAt && by && <span aria-hidden>·</span>}
          {by && <CommitAuthor by={by} />}
        </span>
      )}
      <span>{count(sections, "section")}</span>
      {!repo.goneSince && (
        <span className={styles.changed}>
          {sourceIsOverdue(repo, Date.now()) ? (
            <Badge tone="warning" icon="clock">
              Overdue
            </Badge>
          ) : (
            "Checked"
          )}
          {checked && (
            <time
              dateTime={checked.toISOString()}
              title={checked.toUTCString()}
            >
              {checked.toLocaleTimeString("en-US", {
                hour: "numeric",
                minute: "2-digit",
                timeZone: "UTC",
              })}{" "}
              UTC
            </time>
          )}
        </span>
      )}
    </div>
  );
}

async function Pending({
  accepted,
  spec,
  userId,
}: {
  accepted: boolean;
  spec: Opened;
  userId: string;
}) {
  const decisions = await listWaiting(userId, {
    kind: SPECS.kind,
    onlyLooks: true,
  });
  const proposals = decisions.filter(
    (decision) =>
      decision.status === "waiting" && specOf(decision) === spec.place,
  );
  return (
    <>
      {spec.mark && !spec.repo.goneSince && (
        <div className={styles.pending}>
          <Icon name="file" size={16} />
          <div>
            {badgeOf(spec)}
            <p>
              {accepted
                ? "Reading your accepted version."
                : spec.mark === "new"
                  ? "No accepted version yet."
                  : "Reading the GitHub version. These changes are not accepted."}
            </p>
          </div>
          <Button
            href={accepted ? changePath(spec) : reviewOfSpec(spec)}
            iconEnd="chevron-right"
          >
            Review diff
          </Button>
        </div>
      )}
      {proposals.map((proposal) => {
        const shown = proposal.isUnreadable ? undefined : proposal.shown;
        const from = shown?.from;
        return (
          <div key={proposal.id} className={styles.pending}>
            <Icon name="file" size={16} />
            <div>
              <strong>Pending proposal</strong>
              {shown?.title && (
                <p>
                  <Name text={shown.title} />
                </p>
              )}
              {from && (
                <p>
                  <FromAgent name={from.name} place={from.returnsTo} />
                </p>
              )}
            </div>
            <Button href={proposalPath(proposal.id)} iconEnd="chevron-right">
              Review diff
            </Button>
          </div>
        );
      })}
    </>
  );
}

function Related({
  specs,
  accepted,
}: {
  specs: readonly Listed[];
  accepted: boolean;
}) {
  return (
    <section className={styles.related}>
      <h2>Related specs</h2>
      <ul>
        {specs.map((other) => (
          <li key={other.place}>
            <TextLink
              href={accepted ? acceptedPath(other.place) : pathOfSpec(other)}
            >
              <span dir="auto">{markUp(other.title)}</span>
            </TextLink>
            {!accepted && other.changedAt && <DateOf date={other.changedAt} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RevisionLink({
  repo,
  revision,
}: {
  repo: string;
  revision: Revision;
}) {
  const pull = / \(#([1-9]\d*)\)$|^Merge pull request #([1-9]\d*)\b/.exec(
    revision.message,
  );
  const number = pull?.[1] ?? pull?.[2];
  return number ? (
    <TextLink href={onGithub(`${repo}/pull/${number}`)} external>
      #{number}
    </TextLink>
  ) : (
    <TextLink href={onGithub(`${repo}/commit/${revision.commit}`)} external>
      {revision.commit.slice(0, 7)}
    </TextLink>
  );
}

async function Recent({
  history,
  repo,
  branch,
}: {
  history: Promise<History | undefined>;
  repo: string;
  branch: string;
}) {
  const recent = (await history)?.slice(0, 2);
  if (!recent?.length) return null;
  return (
    <section className={styles.recent}>
      <h2>
        Recent on <bdi>{branch}</bdi>
      </h2>
      <ul>
        {recent.map((revision) => (
          <li key={revision.commit}>
            <Name text={revision.message || "Untitled commit"} />
            <div className={styles.changed}>
              {revision.at && <DateOf date={revision.at} />}
              {revision.by && <CommitAuthor by={revision.by} />}
              <RevisionLink repo={repo} revision={revision} />
            </div>
          </li>
        ))}
      </ul>
      <TextLink href={`#${HISTORY_ID}`}>See history</TextLink>
    </section>
  );
}

async function Revisions({
  history,
  repo,
}: {
  history: Promise<History | undefined>;
  repo: string;
}) {
  const revisions = await history;
  if (!revisions?.length)
    return (
      <p>
        {revisions
          ? "No commits found for this file."
          : "History couldn’t be loaded."}
      </p>
    );
  return (
    <ul>
      {revisions.map((revision) => (
        <li key={revision.commit}>
          {revision.at ? <DateOf date={revision.at} /> : <span />}
          <div>
            <Name text={revision.message || "Untitled commit"} />
            {revision.by && (
              <div className={styles.changed}>
                <CommitAuthor by={revision.by} />
              </div>
            )}
          </div>
          <RevisionLink repo={repo} revision={revision} />
        </li>
      ))}
    </ul>
  );
}
