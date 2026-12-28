import { Button, Card, Icon, TextLink } from "@agent-tools/design-kit";
import { REQUEST_ACCESS } from "../../../access/requested";
import {
  attentionTo,
  breakdown,
  daysOf,
  type Entry,
  groupDay,
  type totalsOf,
} from "../../../activity/ledger";
import { activityHref, type Chosen } from "../../../activity/selection";
import {
  Actor,
  Bar,
  ConnectorMark,
  callHref,
  LedgerRow,
  OutcomeBadge,
  Relative,
} from "./call-row";
import styles from "./page.module.css";

export const countWords = (count: number, singular: string) =>
  `${count} ${singular}${count === 1 ? "" : "s"}`;

export function Ledger({
  entries,
  chosen,
  now,
  timeZone,
  ungrouped = false,
}: {
  entries: Entry[];
  chosen: Chosen;
  now: number;
  timeZone: string;
  ungrouped?: boolean;
}) {
  const longest = Math.max(
    0,
    ...entries
      .filter(({ call }) => call.errorCode !== "approval_required")
      .map(({ call }) => call.durationMs),
  );
  const zone = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "short",
  });
  return (
    <div className={styles.ledger}>
      {daysOf(entries, timeZone, now).map(({ day, title, calls }) => (
        <section key={day} aria-label={title}>
          <div className={styles.day}>
            <h2>{title}</h2>
            <span>{countWords(calls.length, "call")}</span>
            <span className={styles.zone} title={timeZone}>
              {
                zone
                  .formatToParts(calls[0]?.call.createdAt ?? now)
                  .find(({ type }) => type === "timeZoneName")?.value
              }
            </span>
          </div>
          <ul className={styles.rows}>
            {(ungrouped ? calls.map((entry) => [entry]) : groupDay(calls)).map(
              (members) => (
                <LedgerRow
                  key={members[0]?.call.id}
                  members={members}
                  chosen={chosen}
                  now={now}
                  timeZone={timeZone}
                  longest={longest}
                />
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}

export const approvalWords = (totals: ReturnType<typeof totalsOf>) =>
  `${countWords(totals.requests, "approval request")}${
    totals.requests > 0
      ? ` · ${totals.answered} answered · ${totals.denied} denied`
      : ""
  }`;

export function Summary({
  totals,
  count,
  dateRange,
}: {
  totals: ReturnType<typeof totalsOf>;
  count: number;
  dateRange: string;
}) {
  return (
    <section className={styles.summary} aria-label="Activity totals">
      <dl className={styles.summaryAttention}>
        <div className={totals.failed ? styles.failures : undefined}>
          <dt>Failed</dt>
          <dd>{totals.failed}</dd>
        </div>
        <div className={totals.waiting ? styles.waiting : undefined}>
          <dt>Awaiting approval</dt>
          <dd>{totals.waiting}</dd>
        </div>
        <div className={totals.open ? styles.open : undefined}>
          <dt>Open calls</dt>
          <dd>{totals.open}</dd>
        </div>
      </dl>
      <div className={styles.summaryContext}>
        <span>
          <strong>{countWords(count, "call")}</strong>
          {dateRange && ` · ${dateRange}`}
        </span>
        <span>
          {countWords(totals.reads, "read")} /{" "}
          {countWords(totals.writes, "write")}
        </span>
        <span className={styles.requests}>{approvalWords(totals)}</span>
      </div>
    </section>
  );
}

export function Rail({
  entries,
  attention,
  chosen,
  now,
  timeZone,
}: {
  entries: Entry[];
  attention: Entry[];
  chosen: Chosen;
  now: number;
  timeZone: string;
}) {
  return (
    <div className={styles.rail}>
      <Card
        flush
        title={<RailTitle label="Needs attention" count={attention.length} />}
      >
        {attention.length ? (
          <ul className={styles.attention}>
            {attention.map((entry) => {
              const { call, outcome } = entry;
              const kind = attentionTo(outcome);
              const pending = kind === "waiting" && call.approvalId;
              const href = pending
                ? `/approvals/${call.approvalId}`
                : callHref(call, chosen);
              const { verb, what } = entry.operation;
              const action =
                pending && call.tool === REQUEST_ACCESS
                  ? "Review access request"
                  : pending
                    ? `Review request to ${verb} ${what}`
                    : kind === "failed"
                      ? `Inspect failed call to ${verb} ${what}`
                      : `Check call to ${verb} ${what}`;
              const at = pending
                ? (call.approvalCreatedAt ?? call.createdAt)
                : call.createdAt;
              return (
                <li key={call.id}>
                  <div className={styles.attentionTop}>
                    <OutcomeBadge outcome={outcome} />
                    <Relative date={at} now={now} timeZone={timeZone} />
                  </div>
                  <TextLink href={href}>
                    {action.slice(0, action.lastIndexOf(" ") + 1)}
                    <span className={styles.last}>
                      {action.slice(action.lastIndexOf(" ") + 1)}
                      <Icon name="arrow-right" size={12} />
                    </span>
                  </TextLink>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles.railEmpty}>
            No calls need attention in this view.
          </p>
        )}
      </Card>
      {entries.length > 0 && (
        <>
          <Breakdown
            title="By agent"
            by="actor"
            entries={entries}
            chosen={chosen}
          />
          <Breakdown
            title="By connector"
            by="connector"
            entries={entries}
            chosen={chosen}
          />
        </>
      )}
    </div>
  );
}

function RailTitle({
  label,
  count,
}: {
  label: string;
  count: number | string;
}) {
  return (
    <>
      <span>{label}</span> <span className={styles.railCount}>{count}</span>
    </>
  );
}

function Breakdown({
  title,
  by,
  entries,
  chosen,
}: {
  title: string;
  by: "actor" | "connector";
  entries: Entry[];
  chosen: Chosen;
}) {
  return (
    <Card
      flush
      title={<RailTitle label={title} count={`${entries.length} matching`} />}
    >
      <ul className={styles.breakdown}>
        {breakdown(entries, by).map(([id, list]) => {
          const entry = list[0];
          if (!entry) return null;
          return (
            <li key={id}>
              <Button
                variant="ghost"
                href={activityHref({
                  ...chosen,
                  [by]: id === chosen[by] ? undefined : id,
                  [by === "actor" ? "notActor" : "notConnector"]: undefined,
                  filters: "all",
                })}
              >
                {by === "actor" ? (
                  <Actor entry={entry} />
                ) : (
                  <span className={styles.breakdownConnector}>
                    <ConnectorMark entry={entry} size={18} />
                    <span>{entry.connectorName}</span>
                  </span>
                )}
                <span
                  className={styles.share}
                  title={`${Math.round((100 * list.length) / entries.length)}% of matching calls`}
                >
                  <Bar value={list.length} total={entries.length} />
                  <strong>{list.length}</strong>
                </span>
              </Button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
