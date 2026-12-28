import {
  Badge,
  Button,
  CountBadge,
  EmptyState,
  GroupedList,
  InlineAlert,
  ListRow,
  StatusIndicator,
  TextLink,
} from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { confirmedAccess, REQUEST_ACCESS } from "../../../access/requested";
import { actionOf } from "../../../approvals/look";
import { findShownTool, titleShown } from "../../../calls/run-tool";
import {
  delegatedActivity,
  delegatedAnswers,
  delegatedDecisions,
  delegatedSpecs,
} from "../../../db/approval-answers";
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
  pageVersion,
} from "../../../decisions/look";
import { PageHeader } from "../../../design/page-header";
import { Refresh } from "../../../frame/freshness";
import { listWaiting } from "../../../inbox/list";
import { retiredCall, retiredDecision } from "../../../inbox/terminal";
import { seen } from "../../../notify/notify";
import { agoAfter } from "../../../server/time";
import { FromAgent } from "../../agent-place";
import { TaskSessionLink } from "../../task-session-link";
import { UntrustedLine } from "../../untrusted";
import { reviewInSpecs } from "../specs/linked-review";
import { proposalPath } from "../specs/spec-links";
import { approvalBuckets } from "./buckets";
import { OneDecision } from "./decisions/one";
import type { NotSaved } from "./decisions/outcome";
import { AnsweredRow, OverRow, UpdateRow, WaitingRow } from "./decisions/rows";
import { OneUnreadable } from "./decisions/unreadable";
import { viewOf } from "./decisions/views";
import { DelegatedSummary, Delegation } from "./delegation";
import styles from "./inbox.module.css";
import { NoNotifications } from "./no-notifications";
import { type NotRun, outcomeOf } from "./outcome";
import { RailGroup } from "./rail-group";
import { Request, TimeLeft } from "./request";
import { RequestFilter } from "./request-filter";
import { approvalSessionLinks } from "./session-links";

/** Everything that needs the owner, and beside it one of them in full. */
export async function Inbox({
  userId,
  chosen,
  filter,
  notRun,
  notSaved,
  showRequests = false,
  justAnswered,
}: {
  userId: string;
  /** The request or the decision that the page is about. Without one, it's the first in the list. */
  chosen?: string;
  filter?: string | undefined;
  notRun?: NotRun | undefined;
  notSaved?: NotSaved | undefined;
  showRequests?: boolean;
  justAnswered?: string | undefined;
}) {
  const version = await pageVersion(userId, "approvals");
  const refresh = <Refresh page="approvals" version={version} />;
  const [[waitingItems, uncertain], specAnswers] = await Promise.all([
    tidyRequests().then(() =>
      Promise.all([
        listWaiting(userId),
        listRequests(userId, ["running", "unknown"]),
      ]),
    ),
    delegatedSpecs(userId),
    // The next notification can make a sound once the owner has looked.
    seen(userId),
  ]);
  const type =
    filter &&
    [
      "access",
      "calls",
      "questions",
      "actions",
      "notices",
      "decisions",
    ].includes(filter)
      ? filter
      : "";
  const suffix = type ? `?type=${type}` : "";
  const matchesCall = (call: SavedRequest) =>
    !type ||
    type ===
      (call.tool === REQUEST_ACCESS
        ? "access"
        : call.question
          ? "questions"
          : "calls");
  const matchesDecision = ({
    kind,
    status,
  }: {
    kind: string;
    status: string;
  }) =>
    !type ||
    type ===
      (status === "recorded" || kind === "message-update"
        ? "notices"
        : kind === "message-task"
          ? "actions"
          : kind === "message-question" || viewOf(kind).question
            ? "questions"
            : "decisions");
  // Read history after Waiting, and prefer the furthest observed state
  // if a request moves while these reads are in flight.
  const [past, replies, previous] = await Promise.all([
    listEnded(userId),
    listAnswered(userId),
    listOver(userId),
  ]);
  const ended = past.filter(matchesCall);
  const over = previous.filter(matchesDecision);
  const buckets = approvalBuckets(
    waitingItems,
    [...replies, ...uncertain],
    [...past, ...previous],
  );
  const activeIds = new Set(buckets.inProgress.map(({ id }) => id));
  const answered = replies.filter(
    (each) => activeIds.has(each.id) && matchesDecision(each),
  );
  const unsure = uncertain.filter(
    (each) => activeIds.has(each.id) && matchesCall(each),
  );
  const all = buckets.waiting.filter((each) =>
    "request" in each
      ? matchesCall(each.request)
      : matchesDecision(each.decision),
  );
  const waiting = all.flatMap((each) =>
    "request" in each ? [each.request] : [],
  );
  const decisions = all.flatMap((each) =>
    "decision" in each ? [each.decision] : [],
  );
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
  const [request, history] = await Promise.all([
    id ? readRequest(userId, id) : undefined,
    id ? delegatedAnswers(userId, id) : [],
  ]);
  const decision =
    id && !request
      ? ([...decisions, ...answered].find((each) => each.id === id) ??
        (await findDecision(userId, id)))
      : undefined;
  if (chosen && !request && !decision) notFound();
  const sessions = await approvalSessionLinks(
    userId,
    [...waiting, ...unsure, ...ended, ...(request ? [request] : [])],
    [
      ...decisions,
      ...answered,
      ...over,
      ...(decision ? [decision] : []),
    ].filter((item) => !item.isUnreadable),
  );
  const chosenSession = id ? sessions.get(id) : undefined;
  const last = history[0];
  const callAnswer =
    request &&
    history.find(
      ({ activityId }) => activityId === request.delegatedActivityId,
    );
  const acceptedSpecs = (!type || type === "decisions") &&
    specAnswers.length > 0 && (
      <GroupedList
        groups={[
          {
            title: "Specs accepted for you",
            count: specAnswers.length,
            children: specAnswers.map((answer) => (
              <Delegation key={answer.activityId} answer={answer} />
            )),
          },
        ]}
      />
    );
  if (!type && !request && !decision) {
    return (
      <>
        <PageHeader title="Approvals">{refresh}</PageHeader>
        <div className={styles.nothing}>
          <NoNotifications userId={userId} />
          <EmptyState icon="inbox" title="Nothing is waiting for you.">
            An agent asks here before it uses what you set to Ask.
          </EmptyState>
          {acceptedSpecs}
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
      href={`/approvals/${each.id}${suffix}`}
      selected={each.id === id}
      title={
        each.tool === REQUEST_ACCESS
          ? (confirmedAccess.safeParse(each.input).data?.tool ??
            "Ongoing access")
          : (titles.get(each.tool) ?? each.tool)
      }
      subtitle={
        <>
          <span className={`ls-trunc ${styles.about}`}>{subtitle}</span>
          <span className={styles.rowMeta}>
            <Badge tone="info" icon="grid">
              {each.tool === REQUEST_ACCESS
                ? "Access request"
                : each.question
                  ? "Question"
                  : "Tool call"}
            </Badge>
            {trail}
          </span>
          <span className={styles.from}>
            <FromAgent
              name={each.agentName}
              returnsTo={each.agentReturnsTo}
              picture={each.agentPicture}
            />
          </span>
        </>
      }
    />
  );
  /** Ten of them can have the same title. */
  const aboutOf = (each: SavedRequest) => {
    if (each.tool === REQUEST_ACCESS) {
      const input = confirmedAccess.safeParse(each.input).data;
      if (input)
        return `${input.access === "allow" ? "Allow" : "Ask"} until revoked`;
    }
    const action = actionOf(each, foundTools.get(each.tool));
    return action === undefined ? (
      `Asked ${agoAfter(each.createdAt)}`
    ) : (
      <UntrustedLine text={action} />
    );
  };
  const isChosen = (each: { id: string }) => each.id === id;
  const waitingRows = all
    .filter((each) => !("decision" in each && each.decision.status === "stuck"))
    .map((each) => ({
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
          <WaitingRow
            decision={each.decision}
            suffix={suffix}
            isChosen={isChosen(each)}
          />
        ),
    }));
  const inProgress = [
    ...all.flatMap((each) =>
      "decision" in each && each.decision.status === "stuck"
        ? [
            {
              id: each.id,
              content: (
                <WaitingRow
                  decision={each.decision}
                  suffix={suffix}
                  isChosen={isChosen(each.decision)}
                />
              ),
            },
          ]
        : [],
    ),
    ...answered.map((each) => ({
      id: each.id,
      content: (
        <AnsweredRow
          decision={each}
          suffix={suffix}
          isChosen={isChosen(each)}
        />
      ),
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
    ...ended.map((call) => ({ at: call.changedAt, call })),
    ...over
      .filter((decision) => decision.status !== "recorded")
      .map((decision) => ({ at: decision.changedAt, decision })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  const terminal = decided.map((item) =>
    "call" in item ? retiredCall(item.call) : retiredDecision(item.decision),
  );
  const subtotals = (["withdrawn", "superseded", "expired"] as const).map(
    (state) => ({
      state,
      count: terminal.filter((receipt) => receipt?.state === state).length,
    }),
  );
  const [byDecision, byActivity] = await Promise.all([
    delegatedDecisions(
      userId,
      decided.flatMap((item) => ("decision" in item ? [item.decision.id] : [])),
    ),
    delegatedActivity(
      userId,
      decided.flatMap((item) =>
        "call" in item && item.call.delegatedActivityId
          ? [item.call.delegatedActivityId]
          : [],
      ),
    ),
  ]);
  const subtitleOf = (each: SavedRequest) => {
    if (!each.delegatedActivityId) {
      return `${outcomeOf(each).short}, ${agoAfter(each.changedAt)}`;
    }
    const answer = byActivity.get(each.delegatedActivityId);
    return answer ? <DelegatedSummary answer={answer} /> : "Answered for you";
  };
  const decidedRows = decided.map((item) =>
    "call" in item
      ? {
          id: item.call.id,
          content: row(item.call, {
            subtitle: subtitleOf(item.call),
            trail: item.call.status === "done" && (
              <HowItWent ending={item.call.ending} />
            ),
          }),
        }
      : {
          id: item.decision.id,
          content: (
            <OverRow
              decision={item.decision}
              suffix={suffix}
              isChosen={isChosen(item.decision)}
              delegated={byDecision.get(item.decision.id)}
            />
          ),
        },
  );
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
        {refresh}
        <Button href="/approvals/bulk" variant="ghost">
          Withdraw plans
        </Button>
        <div className={styles.requestsLink}>
          {!showRequests && (
            <Button
              href={`/approvals?view=requests${type ? `&type=${type}` : ""}`}
              icon="inbox"
            >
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
            <RequestFilter value={type} />
            <span>
              {waitingRows.length + inProgress.length + decidedRows.length}{" "}
              requests
            </span>
          </header>
          <div className={styles.groups}>
            <NoNotifications userId={userId} />
            <RailGroup
              title="Waiting for you"
              rows={waitingRows}
              sessions={sessions}
              selected={id}
              limit={3}
              waiting
            />
            {inProgress.length > 0 && (
              <RailGroup
                title="In progress"
                rows={inProgress}
                sessions={sessions}
                selected={id}
                limit={2}
              />
            )}
            {subtotals.some(({ count }) => count > 0) && (
              <p>
                {subtotals
                  .filter(({ count }) => count > 0)
                  .map(({ state, count }) => `${count} ${state}`)
                  .join(" · ")}
              </p>
            )}
            {decided.length > 0 && (
              <RailGroup
                title="Decided"
                rows={decidedRows}
                sessions={sessions}
                selected={id}
                limit={2}
              />
            )}
            {acceptedSpecs}
          </div>
          {updates.length > 0 && (
            <div className={styles.updates}>
              <RailGroup
                title="Updates"
                sessions={sessions}
                note="No decision needed"
                selected={id}
                limit={2}
                rows={updates.map((each) => ({
                  id: each.id,
                  content: (
                    <UpdateRow
                      decision={each}
                      suffix={suffix}
                      isChosen={isChosen(each)}
                    />
                  ),
                }))}
              />
            </div>
          )}
        </aside>
        <div className={styles.one} data-flat-workspace>
          {chosenSession !== undefined && (
            <div className={styles.session}>
              <TaskSessionLink href={chosenSession} />
            </div>
          )}
          {!request && !decision && (
            <EmptyState icon="inbox" title="No matching requests">
              Choose another request type to view more.
            </EmptyState>
          )}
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
          {request && (
            <Request {...{ request, notRun, isAlone }} delegated={callAnswer} />
          )}
          {request &&
            history.map((answer) => (
              <Delegation key={answer.activityId} answer={answer} />
            ))}
          {decision &&
            (decision.isUnreadable ? (
              <OneUnreadable {...{ decision, isAlone }} />
            ) : !notSaved && (await reviewInSpecs(userId, decision)) ? (
              <InlineAlert
                tone="neutral"
                title="Spec proposal"
                actions={
                  <TextLink href={proposalPath(decision.id)}>
                    Review proposal
                  </TextLink>
                }
              >
                Review the diff to approve or request changes. Approval marks
                the draft ready for a separate merge on GitHub.
              </InlineAlert>
            ) : (
              <OneDecision
                userId={userId}
                {...{ decision, notSaved, isAlone }}
                asker={await askerOf(decision)}
                delegated={decision.status === "gone" ? undefined : last}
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
