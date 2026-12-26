import {
  Badge,
  Button,
  CountBadge,
  EmptyState,
  InlineAlert,
  ListRow,
  StatusIndicator,
  TextLink,
} from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { actionOf } from "../../../approvals/look";
import { findShownTool, titleShown } from "../../../calls/run-tool";
import {
  listEnded,
  listRequests,
  readRequest,
  type SavedRequest,
  tidyRequests,
} from "../../../db/approvals";
import {
  askerOf,
  findDecision,
  listAnswered,
  listOver,
} from "../../../decisions/look";
import { PageHeader } from "../../../design/page-header";
import { listWaiting } from "../../../inbox/list";
import { seen } from "../../../notify/notify";
import { agoAfter } from "../../../server/time";
import { FromAgent } from "../../agent-place";
import { UntrustedLine } from "../../untrusted";
import { OneDecision } from "./decisions/one";
import type { NotSaved } from "./decisions/outcome";
import { AnsweredRow, OverRow, WaitingRow } from "./decisions/rows";
import { OneUnreadable } from "./decisions/unreadable";
import styles from "./inbox.module.css";
import { NoNotifications } from "./no-notifications";
import { type NotRun, outcomeOf } from "./outcome";
import { RailGroup } from "./rail-group";
import { Request, TimeLeft } from "./request";

/** As many as the list has of what's over. */
const MOST_DECIDED = 10;

/** Everything that needs the owner, and beside it one of them in full. */
export async function Inbox({
  userId,
  chosen,
  notRun,
  notSaved,
  showRequests = false,
  justAnswered,
}: {
  userId: string;
  /** The request or the decision that the page is about. Without one, it's the first in the list. */
  chosen?: string;
  notRun?: NotRun | undefined;
  notSaved?: NotSaved | undefined;
  showRequests?: boolean;
  justAnswered?: string | undefined;
}) {
  // With that, the owner has looked: the next notification makes a sound again.
  await Promise.all([seen(userId), tidyRequests()]);
  const all = await listWaiting(userId);
  const waiting = all.flatMap((each) =>
    "request" in each ? [each.request] : [],
  );
  const decisions = all.flatMap((each) =>
    "decision" in each ? [each.decision] : [],
  );
  const [unsure, ended, answered, over] = await Promise.all([
    listRequests(userId, ["running", "unknown"]),
    listEnded(userId),
    listAnswered(userId),
    listOver(userId),
  ]);
  const foundTools = new Map(
    await Promise.all(
      [...waiting, ...unsure, ...ended].map(
        async (each) =>
          [each.tool, (await findShownTool(each.tool))?.tool] as const,
      ),
    ),
  );
  const titles = new Map(
    await Promise.all(
      [...waiting, ...unsure, ...ended].map(
        async (each) =>
          [each.tool, await titleShown(each.service, each.tool)] as const,
      ),
    ),
  );
  const id =
    chosen ?? [...all, ...answered, ...unsure, ...ended, ...over][0]?.id;
  const request = id ? await readRequest(userId, id) : undefined;
  const decision =
    id && !request
      ? ([...decisions, ...answered].find((each) => each.id === id) ??
        (await findDecision(userId, id)))
      : undefined;
  if (chosen && !request && !decision) notFound();
  if (!request && !decision) {
    return (
      <>
        <PageHeader title="Approvals" />
        <div className={styles.nothing}>
          <NoNotifications userId={userId} />
          <EmptyState icon="inbox" title="Nothing is waiting for you.">
            An agent asks here before it uses what you set to Ask.
          </EmptyState>
        </div>
      </>
    );
  }

  const row = (
    each: SavedRequest,
    { subtitle, trail }: { subtitle: ReactNode; trail?: ReactNode },
  ) => (
    <ListRow
      two
      key={each.id}
      href={`/approvals/${each.id}`}
      selected={each.id === id}
      title={titles.get(each.tool) ?? each.tool}
      subtitle={
        <>
          <span className={`ls-trunc ${styles.about}`}>{subtitle}</span>
          <span className={styles.rowMeta}>
            <Badge tone="info" icon="grid">
              Tool call
            </Badge>
            {trail}
          </span>
          <span className={styles.from}>
            <FromAgent name={each.agentName} place={each.agentReturnsTo} />
          </span>
        </>
      }
    />
  );
  /** Ten of them can have the same title. */
  const aboutOf = (each: SavedRequest) => {
    const action = actionOf(each, foundTools.get(each.tool));
    return action === undefined ? (
      `Asked ${agoAfter(each.createdAt)}`
    ) : (
      <UntrustedLine text={action} />
    );
  };
  const isChosen = (each: { id: string }) => each.id === id;
  const waitingRows = all.map((each) => ({
    id: each.id,
    content:
      "request" in each ? (
        row(each.request, {
          subtitle: each.request.question ? (
            <>
              {each.request.question.from} asks you: {aboutOf(each.request)}
            </>
          ) : (
            aboutOf(each.request)
          ),
          trail: <TimeLeft request={each.request} />,
        })
      ) : (
        <WaitingRow decision={each.decision} isChosen={isChosen(each)} />
      ),
  }));
  const inProgress = [
    ...answered.map((each) => ({
      id: each.id,
      content: <AnsweredRow decision={each} isChosen={isChosen(each)} />,
    })),
    ...unsure.map((each) => ({
      id: each.id,
      content: row(each, {
        subtitle: aboutOf(each),
        trail:
          each.status === "running" ? (
            <StatusIndicator busy>Running</StatusIndicator>
          ) : (
            <StatusIndicator tone="warning">Check it</StatusIndicator>
          ),
      }),
    })),
  ];
  const updates = over.filter((each) => each.status === "recorded");
  const decided = [
    ...ended.map((each) => ({
      id: each.id,
      at: each.changedAt,
      content: row(each, {
        subtitle: `${outcomeOf(each).short}, ${agoAfter(each.changedAt)}`,
        trail: each.status === "done" && <HowItWent ending={each.ending} />,
      }),
    })),
    ...over
      .filter((each) => each.status !== "recorded")
      .map((each) => ({
        id: each.id,
        at: each.changedAt,
        content: <OverRow decision={each} isChosen={isChosen(each)} />,
      })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, MOST_DECIDED);
  const receipt =
    justAnswered &&
    ([...unsure, ...ended].some(
      (each) =>
        each.id === justAnswered &&
        ["done", "denied", "running", "unknown"].includes(each.status),
    ) ||
      [...answered, ...over].some(
        (each) =>
          each.id === justAnswered &&
          !each.isUnreadable &&
          ["yes", "no", "choice"].includes(each.saved?.answer ?? ""),
      ))
      ? justAnswered
      : undefined;
  const isAlone = chosen !== undefined;
  return (
    <>
      <PageHeader title="Approvals" isRepeated>
        <div className={styles.requestsLink}>
          {!showRequests && (
            <Button href="/approvals?view=requests" icon="inbox">
              Requests <CountBadge count={waitingRows.length} />
            </Button>
          )}
        </div>
      </PageHeader>
      <div
        className={`${styles.split} ${showRequests ? styles.showRequests : ""}`}
      >
        <aside className={styles.list} aria-label="Requests">
          <header className={styles.listHeader}>
            <h2>Requests</h2>
            <span>{waitingRows.length} waiting</span>
          </header>
          <div className={styles.groups}>
            <NoNotifications userId={userId} />
            <RailGroup
              title="Waiting for you"
              rows={waitingRows}
              selected={id}
              limit={3}
              waiting
            />
            {inProgress.length > 0 && (
              <RailGroup
                title="In progress"
                rows={inProgress}
                selected={id}
                limit={2}
              />
            )}
            {decided.length > 0 && (
              <RailGroup
                title="Decided"
                rows={decided}
                selected={id}
                limit={2}
              />
            )}
          </div>
          {updates.length > 0 && (
            <div className={styles.updates}>
              <RailGroup
                title="Updates"
                note="No decision needed"
                selected={id}
                limit={2}
                rows={updates.map((each) => ({
                  id: each.id,
                  content: (
                    <OverRow decision={each} isChosen={isChosen(each)} />
                  ),
                }))}
              />
            </div>
          )}
        </aside>
        <div className={styles.one}>
          {receipt && (
            <div className={styles.receipt}>
              <InlineAlert
                tone="success"
                actions={
                  <TextLink href={`/approvals/${receipt}`}>
                    View answer
                  </TextLink>
                }
              >
                Answer saved.
              </InlineAlert>
            </div>
          )}
          {request && <Request {...{ request, notRun, isAlone }} />}
          {decision &&
            (decision.isUnreadable ? (
              <OneUnreadable {...{ decision, isAlone }} />
            ) : (
              <OneDecision
                {...{ decision, notSaved, isAlone }}
                asker={await askerOf(decision)}
              />
            ))}
        </div>
      </div>
    </>
  );
}

/** Of one that ran. The usual says nothing. */
function HowItWent({ ending }: Pick<SavedRequest, "ending">) {
  if (!ending) return <StatusIndicator>Not known</StatusIndicator>;
  return !ending.ok && <StatusIndicator tone="danger">Failed</StatusIndicator>;
}
