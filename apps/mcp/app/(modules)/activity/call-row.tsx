import { AppIconTile, Badge, TextLink } from "@agent-tools/design-kit";
import { Fragment } from "react";
import { REQUEST_ACCESS } from "../../../access/requested";
import {
  type Call,
  type Entry,
  isAnswered,
  ledgerOf,
} from "../../../activity/ledger";
import {
  activityQuery,
  type Chosen,
  type Outcome,
  verdict,
} from "../../../activity/selection";
import type { DelegatedAnswer } from "../../../db/approval-answers";
import type { Via } from "../../../db/schema/activity";
import {
  ProviderMark,
  taskModelProvider,
} from "../../../design/worker-provider";
import { durationOf, shortDayOf } from "../../../server/time";
import { ToolboxTile } from "../../../services/toolbox-tile";
import { AgentPlace, AgentPortrait } from "../../agent-place";
import { TaskSessionLink } from "../../task-session-link";
import { Name, UntrustedLine } from "../../untrusted";
import { DelegatedBy } from "../approvals/delegation";
import { taskAddress } from "../tasks/task-address";
import styles from "./call-row.module.css";

export type { Call } from "../../../activity/ledger";

export const VIA: Record<Via, { label: string; icon: string }> = {
  cli: { label: "CLI", icon: "terminal" },
  mcp: { label: "MCP", icon: "link" },
};

const tone = {
  waiting: "info",
  failed: "danger",
  open: "warning",
  running: "warning",
  done: "success",
} as const;

export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  return (
    <span className={styles.outcome} data-tone={outcome}>
      <Badge
        tone={outcome in tone ? tone[outcome as keyof typeof tone] : "neutral"}
      >
        {verdict[outcome]}
      </Badge>
    </span>
  );
}

export function Relative({
  date,
  now,
  timeZone,
}: {
  date: Date;
  now: number;
  timeZone: string;
}) {
  const minutes = Math.max(0, Math.floor((now - +date) / 60_000));
  const age =
    minutes < 1
      ? "Now"
      : minutes < 60
        ? `${minutes}m`
        : minutes < 1440
          ? `${Math.floor(minutes / 60)}h`
          : minutes < 10_080
            ? `${Math.floor(minutes / 1440)}d`
            : shortDayOf(date, timeZone);
  return (
    <time
      dateTime={date.toISOString()}
      title={date.toLocaleString("en-US", {
        timeZone,
        dateStyle: "medium",
        timeStyle: "long",
      })}
    >
      {age}
    </time>
  );
}

export function Bar({ value, total }: { value: number; total: number }) {
  return (
    <span className={styles.track} aria-hidden="true">
      <span style={{ width: `${total > 0 ? (value / total) * 100 : 0}%` }} />
    </span>
  );
}

export function Duration({ ms, longest }: { ms: number; longest: number }) {
  return (
    <span className={styles.duration}>
      <Bar value={ms} total={longest} />
      <span>{durationOf(ms)}</span>
    </span>
  );
}

export function ConnectorMark({
  entry,
  size = 24,
}: {
  entry: Entry;
  size?: number;
}) {
  return entry.found ? (
    <ToolboxTile service={entry.found.toolbox.service} size={size} />
  ) : (
    <AppIconTile name="Unknown tool" icon="activity" size={size} />
  );
}

export function Actor({
  entry,
  isWhole = false,
  showProvider = true,
}: {
  entry: Entry;
  isWhole?: boolean;
  showProvider?: boolean;
}) {
  const { call, answered, actorName } = entry;
  const place = answered?.agentPlace ?? call.agentReturnsTo;
  const picture = answered ? answered.agentPicture : call.agentPicture;
  return (
    <span className={styles.actor}>
      {picture ? (
        <AgentPortrait name={actorName} picture={picture} origin={place} />
      ) : call.model && showProvider ? (
        <ProviderMark provider={taskModelProvider(call.model)} named />
      ) : !call.model ? (
        <AgentPortrait
          origin={place}
          fallback={call.machineId ? "terminal" : "activity"}
        />
      ) : null}
      {call.machineId && <span className="own-says">You, on</span>}
      <Name text={actorName} isWhole={isWhole} />
      {place && (
        <span
          className={isWhole ? styles.fullPlace : styles.place}
          title={place}
        >
          <AgentPlace text={place} isWhole={isWhole} />
        </span>
      )}
    </span>
  );
}

export function TaskReference({ entry }: { entry: Entry }) {
  const { call, reference } = entry;
  if (!reference) return null;
  return call.taskIssueId ? (
    <TextLink href={taskAddress(call.taskIssueId)}>
      <Name text={reference} />
    </TextLink>
  ) : (
    <Name text={reference} />
  );
}

export function callHref(call: Call, chosen: Chosen = {}, oldest?: Call) {
  const query = activityQuery(chosen);
  if (oldest) query.set("burst", oldest.id);
  return `/activity/${call.id}${query.size ? `?${query}` : ""}`;
}

export function answerSnapshot(context: string): Record<string, unknown> {
  try {
    const snapshot = JSON.parse(context);
    if (snapshot && typeof snapshot === "object" && !Array.isArray(snapshot))
      return snapshot;
  } catch {
    // Older records can be missing the saved context.
  }
  return {};
}

/** A delegated answer describes an approval or spec. The stored tool arguments stay out of its label. */
export function answeredItem({ context, itemId }: DelegatedAnswer) {
  const snapshot = answerSnapshot(context);
  const spec = itemId.includes("/");
  const label: unknown = spec
    ? Object(snapshot.spec).path
    : snapshot.kind === "tool-call"
      ? Object(snapshot.call).tool
      : snapshot.summary;
  const address =
    typeof snapshot.link === "string" ? URL.parse(snapshot.link) : null;
  const href = spec
    ? address?.pathname.startsWith("/specs/")
      ? address.pathname
      : undefined
    : `/approvals/${itemId}`;
  return { href, text: typeof label === "string" && label ? label : itemId };
}

export function AnswerAttribution({ entry }: { entry: Entry }) {
  const { call, delegated } = entry;
  if (delegated) return <DelegatedBy answer={delegated} />;
  if (call.approval === "denied") return "You denied";
  if (call.approval === "unknown") return "You approved, and it may have run";
  if (isAnswered(call)) return "You approved";
}

export function operationWords(entry: Entry) {
  const { call, outcome, operation, found } = entry;
  if (call.tool === REQUEST_ACCESS && call.errorCode === "approval_required")
    return { verb: "requested", what: "ongoing tool access" };
  const verb =
    call.errorCode === "approval_required"
      ? `asked to ${operation.verb}`
      : outcome === "failed" || outcome === "preview"
        ? `tried to ${operation.verb}`
        : outcome === "open" || outcome === "running"
          ? `started to ${operation.verb}`
          : found?.tool.onCallingMachine
            ? `was allowed to ${operation.verb}`
            : operation.past;
  return { verb, what: operation.what };
}

/** A long name breaks behind an underscore, and not in the middle of a word. */
function ToolName({ name }: { name: string }) {
  return name.split("_").map((part, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: The parts of a name stay in order.
    <Fragment key={index}>
      {index > 0 && (
        <>
          _<wbr />
        </>
      )}
      {part}
    </Fragment>
  ));
}

export function LedgerRow({
  members,
  chosen = {},
  now,
  timeZone,
  longest,
}: {
  members: Entry[];
  chosen?: Chosen;
  now: number;
  timeZone: string;
  longest: number;
}) {
  const entry = members[0];
  if (!entry) return null;
  const { call, outcome, target, answered } = entry;
  const oldest = members.length > 1 ? members.at(-1)?.call : undefined;
  const span = oldest
    ? Math.ceil((+call.createdAt - +oldest.createdAt) / 60_000)
    : 0;
  const { verb, what } = operationWords(entry);
  const at = answered?.answeredAt ?? call.createdAt;
  const approval = call.errorCode === "approval_required";
  const timeable =
    !oldest && !approval && outcome !== "open" && outcome !== "running";
  const related = answered && answeredItem(answered);
  return (
    <li className={styles.row} data-outcome={outcome} data-list-row>
      <span className={styles.clock}>
        <Relative date={at} now={now} timeZone={timeZone} />
      </span>
      <span className={styles.node}>
        <ConnectorMark entry={entry} />
      </span>
      <div className={styles.body}>
        <div className={styles.main} data-list-title>
          <a className={styles.title} href={callHref(call, chosen, oldest)}>
            {oldest ? (
              `${members.length} reads · ${entry.operation.what}`
            ) : (
              <>
                <span>{verb}</span> {what}
              </>
            )}
          </a>
          <Actor entry={entry} />
          <span className={styles.side}>
            {oldest ? (
              <Badge>{span > 0 ? `${span} min burst` : "Burst"}</Badge>
            ) : (
              outcome !== "done" && <OutcomeBadge outcome={outcome} />
            )}
            {(entry.delegated || isAnswered(call)) && (
              <span className={styles.attribution}>
                <AnswerAttribution entry={entry} />
              </span>
            )}
            {related && (
              <span className={styles.attribution}>
                {related.href ? (
                  <TextLink href={related.href}>
                    <Name text={related.text} isWhole />
                  </TextLink>
                ) : (
                  <Name text={related.text} isWhole />
                )}
                {" · "}
                <UntrustedLine text={answered.answer} />
              </span>
            )}
          </span>
        </div>
        <div className={styles.meta}>
          {entry.reference && (
            <span className={styles.reference}>
              <TaskReference entry={entry} />
            </span>
          )}
          <code className={styles.tool} dir="ltr">
            {entry.found ? (
              <ToolName name={call.tool} />
            ) : (
              <Name text={call.tool} />
            )}
          </code>
          {target && (
            <span className={styles.target}>
              <Name text={target} />
            </span>
          )}
          <span className={styles.source}>
            {call.via && (
              <Badge icon={VIA[call.via].icon}>{VIA[call.via].label}</Badge>
            )}
            {call.approvalId && <span>Ask</span>}
          </span>
          {timeable && (
            <span className={styles.elapsed}>
              <Duration ms={call.durationMs} longest={longest} />
            </span>
          )}
        </div>
        {call.taskIssueId && (
          <div className={styles.session}>
            <TaskSessionLink href={call.taskSessionHref} />
          </div>
        )}
      </div>
    </li>
  );
}

/** A standalone row for callers which display one call at a time. */
export async function CallRow({
  call,
  answered,
  delegated,
}: {
  call: Call;
  answered?: DelegatedAnswer | undefined;
  delegated?: DelegatedAnswer | undefined;
}) {
  const answers = new Map<string, DelegatedAnswer>();
  if (answered) answers.set(call.id, answered);
  if (delegated && call.delegatedActivityId)
    answers.set(call.delegatedActivityId, delegated);
  const now = Date.now();
  return (
    <LedgerRow
      members={await ledgerOf([call], answers, now)}
      now={now}
      timeZone="UTC"
      longest={call.durationMs}
    />
  );
}
