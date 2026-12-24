import { connectors } from "@agent-tools/catalog";
import {
  EmptyState,
  GroupedList,
  type GroupedListProps,
  ListRow,
  StatusIndicator,
} from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { findToolIn } from "../../../calls/run-tool";
import {
  listEnded,
  listRequests,
  readRequest,
  type SavedRequest,
  tidyRequests,
} from "../../../db/approvals";
import { readPause } from "../../../db/pause";
import { PageHeader } from "../../../design/page-header";
import { listWaiting } from "../../../inbox/list";
import { seen } from "../../../notify/notify";
import { agoAfter } from "../../../server/time";
import { ServiceTile } from "../../../services/service-tile";
import { titleOf } from "../../../services/words";
import { Address, Name, UntrustedLine } from "../../untrusted";
import styles from "./inbox.module.css";
import { actionOf } from "./inputs";
import { NoNotifications } from "./no-notifications";
import { type NotRun, outcomeOf } from "./outcome";
import { Request, TimeLeft } from "./request";

/** What agents asked for, and beside it one request in full. */
export async function Inbox({
  userId,
  chosen,
  notRun,
}: {
  userId: string;
  /** The request that the page is about. Without one, it's the first in the list. */
  chosen?: string;
  notRun?: NotRun | undefined;
}) {
  // With that, the owner has looked: the next notification makes a sound again.
  await Promise.all([seen(userId), tidyRequests()]);
  // The first kind of decision brings its row and its page along.
  const waiting = (await listWaiting(userId)).flatMap((each) =>
    "request" in each ? [each.request] : [],
  );
  const [unsure, ended, pausedSince] = await Promise.all([
    listRequests(userId, ["running", "unknown"]),
    listEnded(userId),
    readPause(userId),
  ]);
  const id = chosen ?? [...waiting, ...unsure, ...ended][0]?.id;
  const request = id ? await readRequest(userId, id) : undefined;
  if (chosen && !request) notFound();
  if (!request) {
    return (
      <>
        <PageHeader title="Approvals" />
        <div className={styles.nothing}>
          <NoNotifications userId={userId} />
          <EmptyState icon="inbox" title="Nothing is waiting for you.">
            Agents ask here before they change something.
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
      lead={<ServiceTile service={each.service} size={32} />}
      title={titleOf(each.service, each.tool)}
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
    const action = actionOf(each, findToolIn(connectors, each.tool)?.tool);
    return action === undefined ? (
      `Asked ${agoAfter(each.createdAt)}`
    ) : (
      <UntrustedLine text={action} />
    );
  };
  const groups: GroupedListProps["groups"] = [
    {
      title: "Waiting",
      count: waiting.length,
      children:
        waiting.length === 0 ? (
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
    },
  ];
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
  if (ended.length > 0) {
    groups.push({
      title: "Decided",
      count: ended.length,
      children: ended.map((each) =>
        row(each, {
          subtitle: `${outcomeOf(each).short}, ${agoAfter(each.changedAt)}`,
          trail: each.status === "done" && <HowItWent ending={each.ending} />,
        }),
      ),
    });
  }
  const isAlone = chosen !== undefined;
  return (
    <>
      <PageHeader
        title={isAlone ? "Request" : "Approvals"}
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
          <Request
            {...{ request, notRun, isAlone }}
            isPaused={pausedSince !== undefined}
          />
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
