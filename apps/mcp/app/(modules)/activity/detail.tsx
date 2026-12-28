import { Button, Card, TextLink } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { REQUEST_ACCESS } from "../../../access/requested";
import {
  type Entry,
  isAnswered,
  pullRequestOf,
  recordedInputs,
} from "../../../activity/ledger";
import {
  activityHref,
  type Chosen,
  verdict,
} from "../../../activity/selection";
import { NO_END } from "../../../db/activity";
import { HOURS_TO_DECIDE } from "../../../db/approvals";
import { durationOf, lengthOf } from "../../../server/time";
import { titleOf, wordsOf } from "../../../services/words";
import { TaskSessionLink } from "../../task-session-link";
import { Name, Untrusted } from "../../untrusted";
import { TaskModel } from "../tasks/task-list";
import { AnswerRecord } from "./answer-record";
import {
  Actor,
  AnswerAttribution,
  ConnectorMark,
  callHref,
  Duration,
  OutcomeBadge,
  Relative,
  TaskReference,
  VIA,
} from "./call-row";
import styles from "./detail.module.css";

function detailTitle({ call, found, answered }: Entry) {
  if (answered) return "Answered for you";
  if (!found) return "Unknown tool";
  if (call.tool === "github_merge_pr") {
    const pull = pullRequestOf(call);
    if (pull) return `Merge pull request #${pull.number}`;
  }
  return found.tool.fromApi
    ? found.tool.title
    : titleOf(found.toolbox.service, call.tool);
}

function stamp(date: Date, timeZone: string) {
  return date.toLocaleTimeString("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

interface Event {
  title: string;
  at?: Date;
  elapsed?: number;
  what?: ReactNode;
  outcome?: Entry["outcome"];
}

function eventsOf(entry: Entry) {
  const { call, outcome, delegated, answered, connectorName } = entry;
  const lifecycle: Event[] = [];
  const asked = call.errorCode === "approval_required";
  const approvedAt =
    delegated?.answeredAt ??
    (call.approval === "denied" || call.approval === "running"
      ? call.approvalChangedAt
      : null);
  if (call.approvalCreatedAt) {
    lifecycle.push({
      title: "Approval requested",
      at: call.approvalCreatedAt,
      what: <Actor entry={entry} isWhole />,
    });
    if (!asked || isAnswered(call)) {
      const denied = asked && call.approval === "denied";
      const attribution =
        !asked && (call.approval === "denied" || !isAnswered(call)) ? (
          "The call used an approval."
        ) : (
          <AnswerAttribution entry={entry} />
        );
      lifecycle.push({
        title: denied ? "Denied" : "Approved",
        ...(approvedAt &&
          (asked || approvedAt <= call.createdAt) && { at: approvedAt }),
        what: attribution,
      });
    }
  }
  if (!asked) {
    const unfinished = call.errorCode === "unfinished";
    lifecycle.push({
      title: answered
        ? "Answer recorded"
        : unfinished
          ? "Call started"
          : "Call recorded",
      at: answered?.answeredAt ?? call.createdAt,
      what: [
        connectorName,
        call.via && VIA[call.via].label,
        call.approvalId && "Ask",
      ]
        .filter(Boolean)
        .join(" · "),
    });
    lifecycle.push({
      title: verdict[outcome],
      ...(unfinished ? {} : { elapsed: call.durationMs }),
      outcome,
      what:
        outcome === "failed" && call.errorCode ? (
          <Name text={call.errorCode} />
        ) : undefined,
    });
  } else if (
    (outcome !== "requested" || !call.approvalCreatedAt) &&
    (!isAnswered(call) || outcome === "running" || outcome === "open")
  ) {
    lifecycle.push({
      title: verdict[outcome],
      outcome,
      ...(outcome === "expired" && call.approvalCreatedAt
        ? {
            at: new Date(+call.approvalCreatedAt + HOURS_TO_DECIDE * 3_600_000),
          }
        : outcome === "cancelled" && call.approvalChangedAt
          ? { at: call.approvalChangedAt }
          : {}),
    });
  }
  return lifecycle;
}

function checksHref(entry: Entry) {
  if (entry.outcome !== "failed" || entry.call.tool !== "github_merge_pr")
    return;
  const pull = pullRequestOf(entry.call);
  if (pull) {
    return activityHref({
      connector: "github",
      q: `github_get_pr_checks ${pull.repo} #${pull.number}`,
    });
  }
}

/** Says whose reads these are, above the list of them. */
export function Burst({ members }: { members: Entry[] }) {
  const [first] = members;
  const last = members.at(-1);
  if (!first || !last) return null;
  const minutes = Math.ceil(
    (+first.call.createdAt - +last.call.createdAt) / 60_000,
  );
  return (
    <section className={styles.verdict} aria-label="Grouped reads">
      <div className={styles.lead}>
        <div className={styles.facts}>
          <ConnectorMark entry={first} />
          <Actor entry={first} />
          <TaskReference entry={first} />
          {first.call.taskIssueId && (
            <TaskSessionLink href={first.call.taskSessionHref} />
          )}
        </div>
        <h1 className="ls-h1">
          {members.length} reads · {first.operation.what}
        </h1>
        <div className={styles.facts}>
          {minutes > 0 && <span>{lengthOf(minutes * 60_000)}</span>}
          <code dir="ltr">{first.call.tool}</code>
        </div>
      </div>
    </section>
  );
}

export function Detail({
  entry,
  recent,
  chosen,
  now,
  timeZone,
}: {
  entry: Entry;
  recent: Entry[];
  chosen: Chosen;
  now: number;
  timeZone: string;
}) {
  const { call, outcome, connectorName, answered, actorName } = entry;
  const at = answered?.answeredAt ?? call.createdAt;
  const approvalHref = call.approvalId
    ? `/approvals/${call.approvalId}`
    : undefined;
  const showsApproval = outcome === "waiting" && approvalHref;
  const checks = checksHref(entry);
  const next = showsApproval || checks;
  // A service can reopen the same approval with a follow-up question. A
  // later answer belongs to that question, rather than this recorded execution.
  const delegated =
    entry.delegated &&
    (call.errorCode === "approval_required" ||
      entry.delegated.answeredAt <= call.createdAt)
      ? entry.delegated
      : undefined;
  const answer = answered ?? delegated;
  const inputs = recordedInputs(call);
  const events = eventsOf({
    ...entry,
    delegated,
    ...(entry.delegated &&
      !delegated && {
        // The later response can't establish who approved this execution.
        call: { ...call, approval: null },
      }),
  });
  const verdictText =
    outcome === "open" || call.errorCode === "unfinished"
      ? NO_END
      : outcome === "waiting"
        ? call.tool === REQUEST_ACCESS
          ? "Only you can grant or deny this access."
          : "Waits for your approval."
        : call.errorCode === "approval_required"
          ? null
          : call.errorMessage;
  const timed =
    call.errorCode !== "approval_required" && call.errorCode !== "unfinished";
  return (
    <>
      <section className={styles.verdict} aria-label="Call verdict">
        <div className={styles.lead}>
          <div className={styles.facts}>
            <ConnectorMark entry={entry} />
            <strong>{connectorName}</strong>
            <OutcomeBadge outcome={outcome} />
            <time dateTime={at.toISOString()}>
              {at.toLocaleString("en-US", {
                timeZone,
                month: "short",
                day: "numeric",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
                timeZoneName: "short",
              })}
            </time>
          </div>
          <h1 className="ls-h1">{detailTitle(entry)}</h1>
        </div>
        {next && (
          <div className={styles.next}>
            <Button href={next} size="sm" iconEnd="arrow-right">
              {showsApproval
                ? call.tool === REQUEST_ACCESS
                  ? "Review access request"
                  : "Review approval"
                : "Find pull request checks"}
            </Button>
          </div>
        )}
        {verdictText && (
          <div className={styles.note}>
            <Untrusted text={verdictText} />
          </div>
        )}
        {!entry.found && (
          <div className={styles.note}>
            <Untrusted text={call.tool} />
          </div>
        )}
        <div className={`${styles.facts} ${styles.metadata}`}>
          <Actor entry={entry} isWhole showProvider={!call.model} />
          {call.model && <TaskModel model={call.model} />}
          <TaskReference entry={entry} />
          {call.taskIssueId && <TaskSessionLink href={call.taskSessionHref} />}
          {entry.found && <code dir="ltr">{call.tool}</code>}
          {call.via && (
            <span>
              {VIA[call.via].label}
              {approvalHref && " · Ask"}
            </span>
          )}
          {timed && (
            <Duration
              ms={call.durationMs}
              longest={Math.max(
                call.durationMs,
                ...recent.map(({ call }) => call.durationMs),
              )}
            />
          )}
          {approvalHref && !showsApproval && (
            <TextLink href={approvalHref}>Approval record</TextLink>
          )}
        </div>
      </section>
      <div className={styles.grid}>
        <Card title="Call lifecycle" flush>
          <ol className={styles.events}>
            {events.map(({ title, at, elapsed, what, outcome }, index) => {
              const previous = events[index - 1]?.at;
              const diff =
                previous && at && +at > +previous ? +at - +previous : elapsed;
              return (
                <li key={title} data-outcome={outcome}>
                  <span className={styles.eventTime}>
                    {at && (
                      <time dateTime={at.toISOString()}>
                        {stamp(at, timeZone)}
                      </time>
                    )}
                    {diff !== undefined && (
                      <span>
                        +{diff >= 60_000 ? lengthOf(diff) : durationOf(diff)}
                      </span>
                    )}
                  </span>
                  <span className={styles.dot} aria-hidden="true" />
                  <div>
                    <strong>{title}</strong>
                    {what && <div className={styles.eventNote}>{what}</div>}
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
        <Card title="Recorded inputs" flush>
          {inputs.length ? (
            <dl className={styles.inputs}>
              {inputs.map(([key, value]) => (
                <div key={key}>
                  <dt>
                    <Name text={wordsOf(key)} />
                  </dt>
                  <dd>
                    <Untrusted
                      text={
                        typeof value === "string"
                          ? value
                          : JSON.stringify(value)
                      }
                    />
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className={styles.empty}>No inputs recorded.</p>
          )}
        </Card>
      </div>
      {answer && <AnswerRecord answer={answer} />}
      {recent.length > 0 && (
        <Card
          title={
            <>
              Recent calls from <Name text={actorName} />
            </>
          }
          flush
        >
          <ul className={styles.recent}>
            {recent.map((other) => (
              <li key={other.call.id}>
                <TextLink href={callHref(other.call, chosen)}>
                  {detailTitle(other)}
                </TextLink>
                <Relative
                  date={other.call.createdAt}
                  now={now}
                  timeZone={timeZone}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
