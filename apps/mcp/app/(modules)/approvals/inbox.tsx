import {
  EmptyState,
  GroupedList,
  type GroupedListProps,
  ListRow,
  StatusIndicator,
} from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { listWaiting } from "../../../approvals/decide";
import {
  listEnded,
  listRequests,
  readRequest,
  type SavedRequest,
  tidyRequests,
} from "../../../db/approvals";
import { PageHeader } from "../../../design/page-header";
import { ServiceTile } from "../../../services/service-tile";
import { titleOf } from "../../../services/words";
import { ago } from "../../../time";
import { Untrusted } from "../../untrusted";
import styles from "./inbox.module.css";
import { type NotRun, OUTCOMES } from "./outcome";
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
  await tidyRequests();
  const waiting = await listWaiting(userId);
  const [unsure, ended] = await Promise.all([
    listRequests(userId, ["running", "unknown"]),
    listEnded(userId),
  ]);
  const id = chosen ?? [...waiting, ...unsure, ...ended][0]?.id;
  const request = id ? await readRequest(userId, id) : undefined;
  if (chosen && !request) notFound();
  if (!request) {
    return (
      <>
        <PageHeader title="Approvals" />
        <div className={styles.nothing}>
          <EmptyState icon="inbox" title="Nothing is waiting for you.">
            Agents ask here before they change something.
          </EmptyState>
        </div>
      </>
    );
  }

  const { result } = request;
  const refusal =
    result?.ok === false
      ? result.error.message
      : ended.find((each) => each.id === id)?.errorMessage;
  const row = (
    each: Pick<SavedRequest, "id" | "service" | "tool">,
    { subtitle, trail }: { subtitle: ReactNode; trail?: ReactNode },
  ) => (
    <ListRow
      key={each.id}
      href={`/approvals/${each.id}`}
      selected={each.id === id}
      lead={<ServiceTile service={each.service} size={32} />}
      title={titleOf(each.service, each.tool)}
      subtitle={subtitle}
      trail={trail}
    />
  );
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
              subtitle: (
                <>
                  <Untrusted text={each.agentName} />{" "}
                  {ago(each.createdAt).toLowerCase()}
                </>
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
          subtitle: `You approved, ${ago(each.changedAt).toLowerCase()}`,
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
          subtitle: `${OUTCOMES[each.status].short}, ${ago(each.changedAt).toLowerCase()}`,
          trail: each.errorMessage !== null && (
            <StatusIndicator tone="danger">Failed</StatusIndicator>
          ),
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
          <GroupedList groups={groups} />
        </div>
        <div className={styles.one}>
          <Request
            request={request}
            notRun={notRun}
            refusal={refusal ?? undefined}
            isAlone={isAlone}
          />
        </div>
      </div>
    </>
  );
}
