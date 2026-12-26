import {
  EmptyState,
  GroupedList,
  type GroupedListProps,
  ListRow,
  StatusIndicator,
} from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { findShownTool, titleShown } from "../../../calls/run-tool";
import {
  listEnded,
  listRequests,
  readRequest,
  type SavedRequest,
  tidyRequests,
} from "../../../db/approvals";
import { readPause } from "../../../db/pause";
import { findDecision, listAnswered, listOver } from "../../../decisions/look";
import { PageHeader } from "../../../design/page-header";
import { listWaiting } from "../../../inbox/list";
import { seen } from "../../../notify/notify";
import { agoAfter } from "../../../server/time";
import { ToolboxTile } from "../../../services/toolbox-tile";
import { Address, Name, UntrustedLine } from "../../untrusted";
import { OneDecision } from "./decisions/one";
import type { NotSaved } from "./decisions/outcome";
import { answeredGroups, OverRow, waitingGroups } from "./decisions/rows";
import { OneUnreadable } from "./decisions/unreadable";
import { viewOf } from "./decisions/views";
import styles from "./inbox.module.css";
import { actionOf } from "./inputs";
import { NoNotifications } from "./no-notifications";
import { type NotRun, outcomeOf } from "./outcome";
import { Request, TimeLeft } from "./request";

/** As many as the list has of what's over. */
const MOST_DECIDED = 10;

/** Everything that needs the owner, and beside it one of them in full. */
export async function Inbox({
  userId,
  chosen,
  notRun,
  notSaved,
}: {
  userId: string;
  /** The request or the decision that the page is about. Without one, it's the first in the list. */
  chosen?: string;
  notRun?: NotRun | undefined;
  notSaved?: NotSaved | undefined;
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
  const [unsure, ended, answered, over, pausedSince] = await Promise.all([
    listRequests(userId, ["running", "unknown"]),
    listEnded(userId),
    listAnswered(userId),
    listOver(userId),
    readPause(userId),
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
          [
            each.tool,
            foundTools.get(each.tool)?.title ??
              (await titleShown(each.service, each.tool)),
          ] as const,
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
      lead={<ToolboxTile service={each.service} size={32} />}
      title={titles.get(each.tool) ?? each.tool}
      subtitle={
        <>
          <span className={`ls-trunc ${styles.about}`}>{subtitle}</span>
          <span className={styles.from}>
            From <Name text={each.agentName} />{" "}
            <span className="ls-sr">at</span>{" "}
            <Address text={each.agentReturnsTo} />
          </span>
        </>
      }
      trail={trail}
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
  const isEmpty = waiting.length === 0;
  const groups: GroupedListProps["groups"] = [];
  if (!isEmpty || decisions.length === 0) {
    groups.push({
      title: decisions.length === 0 ? "Waiting" : "Approvals",
      count: waiting.length,
      children: isEmpty ? (
        <p className={styles.none}>Nothing is waiting for you.</p>
      ) : (
        waiting.map((each) =>
          row(each, {
            subtitle: each.question ? (
              <>
                {each.question.from} asks you: {aboutOf(each)}
              </>
            ) : (
              aboutOf(each)
            ),
            trail: <TimeLeft request={each} />,
          }),
        )
      ),
    });
  }
  groups.push(...waitingGroups(decisions, id), ...answeredGroups(answered, id));
  if (unsure.length > 0) {
    groups.push({
      title: "No answer yet",
      count: unsure.length,
      children: unsure.map((each) =>
        row(each, {
          subtitle: aboutOf(each),
          trail:
            each.status === "running" ? (
              <StatusIndicator busy>Running</StatusIndicator>
            ) : (
              <StatusIndicator tone="warning">Check it</StatusIndicator>
            ),
        }),
      ),
    });
  }
  const decided = [
    ...ended.map((each) => ({
      at: each.changedAt,
      row: row(each, {
        subtitle: `${outcomeOf(each).short}, ${agoAfter(each.changedAt)}`,
        trail: each.status === "done" && <HowItWent ending={each.ending} />,
      }),
    })),
    ...over.map((each) => ({
      at: each.changedAt,
      row: <OverRow key={each.id} decision={each} isChosen={each.id === id} />,
    })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, MOST_DECIDED);
  if (decided.length > 0) {
    groups.push({
      title: "Decided",
      count: decided.length,
      children: decided.map((each) => each.row),
    });
  }
  const isAlone = chosen !== undefined;
  return (
    <>
      <PageHeader
        title={!isAlone ? "Approvals" : nameOf(decision)}
        {...(isAlone && {
          parents: [{ label: "Approvals", href: "/approvals", icon: "inbox" }],
        })}
      />
      <div
        className={`ls-split ${styles.split} ${isAlone ? styles.alone : ""}`}
      >
        <div className={styles.list}>
          <NoNotifications userId={userId} />
          <GroupedList groups={groups} />
        </div>
        <div className={styles.one}>
          {request && (
            <Request
              {...{ request, notRun, isAlone }}
              isPaused={pausedSince !== undefined}
            />
          )}
          {decision &&
            (decision.isUnreadable ? (
              <OneUnreadable {...{ decision, isAlone }} />
            ) : (
              <OneDecision {...{ decision, notSaved, isAlone }} />
            ))}
        </div>
      </div>
    </>
  );
}

/** What the page of one thing is called. */
const nameOf = (decision?: { kind: string }) =>
  decision ? viewOf(decision.kind).name : "Request";

/** Of one that ran. The usual says nothing. */
function HowItWent({ ending }: Pick<SavedRequest, "ending">) {
  if (!ending) return <StatusIndicator>Not known</StatusIndicator>;
  return !ending.ok && <StatusIndicator tone="danger">Failed</StatusIndicator>;
}
