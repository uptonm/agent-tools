import { Button, Card, TextLink } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { NO_END } from "../../../db/activity";
import { HOURS_TO_DECIDE } from "../../../db/approvals";
import { taskModelName } from "../../../design/worker-provider";
import { durationOf, lengthOf } from "../../../server/time";
import { titleOf, wordsOf } from "../../../services/words";
import { Name, Untrusted } from "../../untrusted";
import {
  Actor,
  AnswerAttribution,
  answeredItem,
  ConnectorMark,
  callHref,
  Duration,
  OutcomeBadge,
  Relative,
  TaskReference,
  VIA,
} from "./call-row";
import styles from "./detail.module.css";
import { type Entry, isAnswered, recordedInputs, verdict } from "./ledger";
import type { Chosen } from "./selection";

function detailTitle({ call, found, answered }: Entry) {
  if (answered) return "Answered for you";
  if (!found) return "Unknown tool";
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
  if (call.approvalCreatedAt) {
    lifecycle.push({ title: "Approval requested", at: call.approvalCreatedAt });
    if (isAnswered(call)) {
      lifecycle.push({
        title: call.approval === "denied" ? "Denied" : "Approved",
        ...((delegated?.answeredAt ??
          (call.approval !== "done" && call.approval !== "unknown"
            ? call.approvalChangedAt
            : null)) && {
          at:
            delegated?.answeredAt ??
            call.approvalChangedAt ??
            call.approvalCreatedAt,
        }),
        what: <AnswerAttribution entry={entry} />,
      });
    }
  }
  if (!asked) {
    const unfinished = call.errorCode === "unfinished";
    lifecycle.push({
      title: unfinished ? "Call started" : "Call recorded",
      at: answered?.answeredAt ?? call.createdAt,
      what: [connectorName, call.via && VIA[call.via].label]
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
  } else if (!isAnswered(call) || outcome === "running" || outcome === "open") {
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
  const related = answered && answeredItem(answered);
  const inputs = recordedInputs(call);
  const events = eventsOf(entry);
  const verdictText =
    outcome === "open" || call.errorCode === "unfinished"
      ? NO_END
      : outcome === "waiting"
        ? "Waits for your approval."
        : call.errorCode === "approval_required"
          ? null
          : call.errorMessage;
  const timed =
    call.errorCode !== "approval_required" && call.errorCode !== "unfinished";
  return (
    <>
      <section className={styles.verdict} aria-label="Call verdict">
        <div className={styles.verdictTop}>
          <div className={styles.facts}>
            <ConnectorMark entry={entry} />
            <strong>{connectorName}</strong>
            <OutcomeBadge outcome={outcome} />
            <time dateTime={at.toISOString()}>
              {at.toLocaleString("en-US", {
                timeZone,
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </time>
          </div>
          {outcome === "waiting" && approvalHref && (
            <Button href={approvalHref} iconEnd="arrow-right">
              Review approval
            </Button>
          )}
        </div>
        <h1 className="ls-h1">{detailTitle(entry)}</h1>
        {verdictText && <Untrusted text={verdictText} />}
        {answered && (
          <div className={styles.answer}>
            {related?.href && (
              <TextLink href={related.href}>
                <Name text={related.text} />
              </TextLink>
            )}
            <Untrusted text={answered.answer} />
          </div>
        )}
        <div className={styles.facts}>
          <Actor entry={entry} isWhole />
          {call.model && <Name text={taskModelName(call.model)} />}
          <TaskReference entry={entry} />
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
          {approvalHref && (
            <TextLink href={approvalHref}>Approval record</TextLink>
          )}
        </div>
        {!entry.found && <Untrusted text={call.tool} />}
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
                    {what && <p>{what}</p>}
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
