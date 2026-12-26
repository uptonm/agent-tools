import {
  AppIconTile,
  CountdownLabel,
  type GroupedListProps,
  ListRow,
  StatusIndicator,
} from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import type { DelegatedAnswer } from "../../../../db/approval-answers";
import {
  type Decision,
  type LookedUp,
  UNREADABLE,
  type Unreadable,
} from "../../../../decisions/look";
import { agoAfter } from "../../../../server/time";
import { FromAgent } from "../../../agent-place";
import { UntrustedLine } from "../../../untrusted";
import { DelegatedSummary } from "../delegation";
import styles from "../inbox.module.css";
import { outcomeOf } from "./outcome";
import { viewOf } from "./views";

type Groups = GroupedListProps["groups"];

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
  isChosen,
}: {
  decision: Pick<Decision, "id" | "kind" | "title">;
  subtitle: ReactNode;
  from?: { name: string; returnsTo: string } | undefined;
  trail?: ReactNode;
  isChosen: boolean;
}) {
  return (
    <ListRow
      two
      href={`/approvals/${id}`}
      selected={isChosen}
      lead={<KindTile kind={kind} size={32} />}
      title={title}
      subtitle={
        <>
          <span className={`ls-trunc ${styles.about}`}>{subtitle}</span>
          {from && (
            <span className={styles.from}>
              <FromAgent name={from.name} place={from.returnsTo} />
            </span>
          )}
        </>
      }
      trail={trail}
    />
  );
}

/** One that isn't over, as things are now. */
function OpenRow({
  decision,
  trail,
  isChosen,
}: {
  decision: LookedUp | Unreadable;
  trail: ReactNode;
  isChosen: boolean;
}) {
  const asked = `Asked ${agoAfter(decision.createdAt)}`;
  if (decision.isUnreadable) {
    return (
      <Row
        decision={{ ...decision, title: UNREADABLE }}
        subtitle={asked}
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
      from={from}
      trail={trail}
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

/** What needs the owner, with a group for each kind, in the order that they come in. */
export function waitingGroups(
  waiting: readonly (LookedUp | Unreadable)[],
  chosen: string | undefined,
): Groups {
  const kinds = [...new Set(waiting.map(({ kind }) => kind))];
  return kinds.map((kind) => {
    const own = waiting.filter((each) => each.kind === kind);
    return {
      title: viewOf(kind).group,
      count: own.length,
      children: own.map((each) => (
        <OpenRow
          key={each.id}
          decision={each}
          trail={<Need decision={each} />}
          isChosen={each.id === chosen}
        />
      )),
    };
  });
}

/** What the owner answered and isn't carried out yet. */
export const answeredGroups = (
  answered: readonly (LookedUp | Unreadable)[],
  chosen: string | undefined,
): Groups =>
  answered.length === 0
    ? []
    : [
        {
          title: "Not finished yet",
          count: answered.length,
          children: answered.map((each) => (
            <OpenRow
              key={each.id}
              decision={each}
              trail={<StatusIndicator busy>Trying</StatusIndicator>}
              isChosen={each.id === chosen}
            />
          )),
        },
      ];

/** One that's over. What it was about may be gone, so it has the title from when it was asked. */
export const OverRow = ({
  decision,
  isChosen,
  delegated,
}: {
  decision: Decision;
  delegated?: DelegatedAnswer | undefined;
  isChosen: boolean;
}) => (
  <Row
    decision={decision}
    subtitle={
      delegated && decision.status === "done" ? (
        <DelegatedSummary answer={delegated} />
      ) : (
        `${outcomeOf(decision).short}, ${agoAfter(decision.changedAt)}`
      )
    }
    isChosen={isChosen}
  />
);
