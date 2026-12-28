import {
  AppIconTile,
  Badge,
  CountdownLabel,
  ListRow,
  StatusIndicator,
} from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import type { AgentIdentity } from "../../../../db/agent-profiles";
import type { DelegatedAnswer } from "../../../../db/approval-answers";
import type { Shown } from "../../../../decisions/kind";
import {
  type Decision,
  type LookedUp,
  type PresentedDecision,
  UNREADABLE,
  type Unreadable,
} from "../../../../decisions/look";
import { agoAfter } from "../../../../server/time";
import { FromAgent } from "../../../agent-place";
import { UntrustedLine } from "../../../untrusted";
import { DelegatedSummary } from "../delegation";
import styles from "../inbox.module.css";
import { outcomeOf, recordedAnswer } from "./outcome";
import { UpdateRead } from "./update-read";
import { viewOf } from "./views";

/** The icon of its kind. What it is stands next to it, so screen readers skip it. */
export function KindTile({ kind, size }: { kind: string; size: number }) {
  const { name, icon } = viewOf(kind);
  return (
    <span aria-hidden style={{ display: "inline-flex" }}>
      <AppIconTile name={name} icon={icon} size={size} />
    </span>
  );
}

/** How long the owner still has, if its time ever runs out. */
export const TimeToAnswer = ({
  endsAt,
  prefix = "",
}: Pick<Decision, "endsAt"> & { prefix?: string }) =>
  endsAt && (
    <CountdownLabel
      paused
      prefix={prefix}
      seconds={Math.max(0, (endsAt.getTime() - Date.now()) / 1000)}
    />
  );

function Row({
  decision: { id, kind, title },
  subtitle,
  from,
  trail,
  suffix,
  isChosen,
}: {
  decision: Pick<Decision, "id" | "kind" | "title">;
  subtitle: ReactNode;
  from?: AgentIdentity | undefined;
  trail?: ReactNode;
  suffix?: string | undefined;
  isChosen: boolean;
}) {
  const { name, icon } = viewOf(kind);
  return (
    <ListRow
      two
      href={`/approvals/${id}${suffix ?? ""}`}
      selected={isChosen}
      title={title}
      subtitle={
        <>
          <span className={`ls-trunc ${styles.about}`}>{subtitle}</span>
          <span className={styles.rowMeta}>
            <Badge
              tone={kind === "start-plan" ? "warning" : "neutral"}
              icon={icon}
            >
              {name}
            </Badge>
            {trail}
          </span>
          {from && (
            <span className={styles.from}>
              <FromAgent {...from} />
            </span>
          )}
        </>
      }
    />
  );
}

/** One that isn't over, as things are now. */
function OpenRow({
  decision,
  trail,
  suffix,
  isChosen,
}: {
  decision: LookedUp | Unreadable;
  trail: ReactNode;
  suffix?: string | undefined;
  isChosen: boolean;
}) {
  const asked = `Asked ${agoAfter(decision.createdAt)}`;
  if (decision.isUnreadable) {
    return (
      <Row
        decision={{ ...decision, title: UNREADABLE }}
        subtitle={asked}
        suffix={suffix}
        isChosen={isChosen}
      />
    );
  }
  const { shown, title } = decision;
  const { line, words, from, details } = shown ?? {};
  const { Line } = viewOf(decision.kind);
  const own = Line && details !== undefined && <Line details={details} />;
  return (
    <Row
      decision={{ ...decision, title: shown?.title ?? title }}
      subtitle={
        own || (line ?? (words ? <UntrustedLine text={words} /> : asked))
      }
      from={from ?? decision.requester}
      trail={trail}
      suffix={suffix}
      isChosen={isChosen}
    />
  );
}

/** What stands at the end of the row of one that needs the owner. */
function Need({ decision }: { decision: LookedUp | Unreadable }) {
  if (decision.isUnreadable) return null;
  if (decision.status === "stuck") {
    return <StatusIndicator tone="danger">Not finished</StatusIndicator>;
  }
  if (!decision.shown) {
    return <StatusIndicator tone="warning">Can't be shown</StatusIndicator>;
  }
  return <TimeToAnswer endsAt={decision.endsAt} />;
}

export const WaitingRow = ({
  decision,
  suffix,
  isChosen,
}: {
  decision: LookedUp | Unreadable;
  suffix?: string | undefined;
  isChosen: boolean;
}) => (
  <OpenRow
    {...{ decision, isChosen, suffix }}
    trail={<Need decision={decision} />}
  />
);

export const AnsweredRow = ({
  decision,
  suffix,
  isChosen,
}: {
  decision: LookedUp | Unreadable;
  suffix?: string | undefined;
  isChosen: boolean;
}) => (
  <OpenRow
    {...{ decision, isChosen, suffix }}
    trail={<StatusIndicator busy>Trying</StatusIndicator>}
  />
);

/** One that's over. What it was about may be gone, so it has the title from when it was asked. */
export function OverRow({
  decision,
  suffix,
  isChosen,
  delegated,
}: {
  decision: PresentedDecision;
  delegated?: DelegatedAnswer | undefined;
  suffix?: string | undefined;
  isChosen: boolean;
}) {
  const answer = decision.status === "done" && recordedAnswer(decision);
  return (
    <Row
      decision={decision}
      from={decision.requester}
      subtitle={
        delegated && decision.status === "done" ? (
          <DelegatedSummary answer={delegated} />
        ) : (
          <>
            {outcomeOf(decision).short}, {agoAfter(decision.changedAt)}
            {answer && (
              <>
                {" "}
                · <UntrustedLine text={answer} />
              </>
            )}
          </>
        )
      }
      suffix={suffix}
      isChosen={isChosen}
    />
  );
}

export function UpdateRow({
  decision,
  suffix,
  isChosen,
}: {
  decision: PresentedDecision;
  suffix?: string | undefined;
  isChosen: boolean;
}) {
  const shown = decision.context as Shown | undefined;
  return (
    <Row
      decision={decision}
      subtitle={
        shown?.words ? (
          <UntrustedLine text={shown.words} />
        ) : (
          agoAfter(decision.createdAt)
        )
      }
      from={shown?.from}
      trail={<UpdateRead id={decision.id} row />}
      suffix={suffix}
      isChosen={isChosen}
    />
  );
}
