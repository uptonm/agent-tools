"use client";

import {
  Badge,
  Button,
  EmptyState,
  Icon,
  IconButton,
  SearchField,
  Select,
  Tabs,
} from "@agent-tools/design-kit";
import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";
import type { NotificationEntry } from "../../../db/notifications";
import {
  ProviderMark,
  taskModelProvider,
} from "../../../design/worker-provider";
import {
  deliveryOf,
  type Filters,
  matchingEntries,
  outcomes,
  reasonOptions,
  reasons,
  requestOf,
  titleOf,
} from "../../../notify/log-entries";
import { AgentPortrait } from "../../agent-portrait";
import { Name } from "../../untrusted";
import styles from "./log.module.css";

export function Reason({ reason }: { reason: NotificationEntry["reason"] }) {
  const { label, tone } = reasons[reason];
  return <Badge tone={tone}>{label}</Badge>;
}

export function Sender({ entry }: { entry: NotificationEntry }) {
  return (
    <span className={styles.sender}>
      {entry.fromPicture && (
        <AgentPortrait name={entry.from} picture={entry.fromPicture} />
      )}
      {entry.model && (
        <ProviderMark provider={taskModelProvider(entry.model)} named />
      )}
      <span className={styles.cut}>
        <Name text={entry.from ?? "Agent Tools"} />
      </span>
    </span>
  );
}

function LogRow({
  entry,
  clock,
}: {
  entry: NotificationEntry;
  clock: Intl.DateTimeFormat;
}) {
  const { outcome, count, problems, sounded } = deliveryOf(entry);
  const title = titleOf(entry);
  const context = requestOf(entry);
  return (
    <li>
      <Link
        href={`/notifications/${entry.id}`}
        className={styles.row}
        data-outcome={outcome}
      >
        <time
          dateTime={entry.createdAt.toISOString()}
          className={styles.number}
        >
          {clock.format(entry.createdAt)}
        </time>
        <Reason reason={entry.reason} />
        <strong className={styles.title}>{title}</strong>
        <span className={`${styles.context} ${styles.cut}`}>
          <Name text={context} />
        </span>
        <span className={styles.from}>
          <Sender entry={entry} />
        </span>
        <span className={styles.delivery}>
          <span className={styles.number}>{count}</span>
          {problems && <span className={styles.cut}>{problems}</span>}
        </span>
        <span className={styles.sound}>
          {sounded ? (
            <>
              <Icon name="bell" size={12} /> Sounded
            </>
          ) : (
            "–"
          )}
        </span>
        <span className={styles.outcome}>
          {outcome}
          {entry.terminal && (
            <span className={styles.cut}>
              {" "}
              · <Name text={entry.terminal.actor.name} /> ·{" "}
              <Name text={entry.terminal.reason} />
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

function byDay(entries: NotificationEntry[], format: Intl.DateTimeFormat) {
  const groups = new Map<string, NotificationEntry[]>();
  for (const entry of entries) {
    const day = format.format(entry.createdAt);
    const group = groups.get(day);
    if (group) group.push(entry);
    else groups.set(day, [entry]);
  }
  return groups;
}

export function NotificationLog({
  entries,
  initial,
  health,
  zone,
  now,
  limit,
}: {
  entries: NotificationEntry[];
  initial: Filters;
  health: ReactNode;
  zone: string;
  now: number;
  limit: number;
}) {
  const [filters, setFilters] = useState(initial);
  const [queryOpen, setQueryOpen] = useState(
    Boolean(initial.outcome || initial.q),
  );
  const format = useMemo(
    () => ({
      day: new Intl.DateTimeFormat("en-CA", {
        dateStyle: "short",
        timeZone: zone,
      }),
      displayDay: new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        timeZone: zone,
      }),
      weekday: new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        timeZone: zone,
      }),
      clock: new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: zone,
      }),
    }),
    [zone],
  );
  const selected = matchingEntries(entries, filters);
  const counts = new Map(
    reasonOptions.map((reason) => [
      reason,
      entries.filter((entry) => entry.reason === reason).length,
    ]),
  );
  const active = [
    filters.reason && reasons[filters.reason].label,
    filters.outcome,
    filters.q.trim() && `Search “${filters.q.trim()}”`,
  ].filter(Boolean);
  const today = format.day.format(now);
  const yesterday = format.day.format(now - 86_400_000);

  function change(next: Filters) {
    setFilters(next);
    const params = new URLSearchParams();
    if (next.reason) params.set("reason", next.reason);
    if (next.outcome) params.set("outcome", next.outcome);
    if (next.q.trim()) params.set("q", next.q.trim());
    window.history.replaceState(
      null,
      "",
      params.size ? `/notifications?${params}` : "/notifications",
    );
  }

  return (
    <div className={styles.log}>
      <div className={styles.toolbar}>
        <div data-workspace-tabs className={styles.reasons}>
          <Tabs
            label="Filter by reason"
            value={filters.reason || "all"}
            items={[
              { id: "all", label: "All", count: entries.length },
              ...reasonOptions.map((reason) => ({
                id: reason,
                label: reasons[reason].label,
                count: counts.get(reason) ?? 0,
              })),
            ]}
            onChange={(id) =>
              change({
                ...filters,
                reason: reasonOptions.find((reason) => reason === id) ?? "",
              })
            }
          />
        </div>
        <div className={styles.phoneFilter}>
          <IconButton
            size="touch"
            icon="search"
            label={
              queryOpen
                ? "Hide search and outcome filters"
                : "Show search and outcome filters"
            }
            aria-expanded={queryOpen}
            onClick={() => setQueryOpen(!queryOpen)}
          />
        </div>
        <div className={styles.query} data-open={queryOpen}>
          <Select
            options={[{ label: "All outcomes", value: "" }, ...outcomes]}
            value={filters.outcome}
            onChange={(outcome) =>
              change({
                ...filters,
                outcome: outcomes.find((each) => each === outcome) ?? "",
              })
            }
            aria-label="Outcome"
          />
          <SearchField
            value={filters.q}
            onChange={(q) => change({ ...filters, q: q.slice(0, 200) })}
            placeholder="Search log"
          />
        </div>
      </div>
      {health}
      <section className={styles.stream} aria-label="Notification events">
        <div className={styles.columns} aria-hidden="true">
          <span>Time</span>
          <span>Reason</span>
          <span>Notification</span>
          <span className={styles.context}>Request</span>
          <span className={styles.from}>From</span>
          <span className={styles.delivery}>Device delivery</span>
          <span className={styles.sound}>Sound</span>
          <span className={styles.outcome}>Outcome</span>
        </div>
        {[...byDay(selected, format.day)].map(([date, group]) => {
          const first = group[0]?.createdAt;
          if (!first) return null;
          return (
            <section className={styles.day} key={date}>
              <h2>
                {format.displayDay.format(first)}
                <span>
                  {date === today
                    ? "Today"
                    : date === yesterday
                      ? "Yesterday"
                      : format.weekday.format(first)}
                </span>
              </h2>
              <ul>
                {group.map((entry) => (
                  <LogRow key={entry.id} entry={entry} clock={format.clock} />
                ))}
              </ul>
            </section>
          );
        })}
        {!selected.length && (
          <EmptyState
            icon="bell"
            title={
              active.length ? "No matching notifications" : "Nothing sent yet"
            }
          >
            {active.length
              ? "Change the filters or search for a different notification."
              : "Questions, approvals, tests and access requests will appear here."}
          </EmptyState>
        )}
      </section>
      {(active.length > 0 || entries.length === limit) && (
        <footer className={styles.summary}>
          <span role="status">
            {active.length
              ? `${selected.length} of ${entries.length} · ${active.join(" · ")}`
              : `Latest ${limit} notifications`}
          </span>
          {active.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => change({ reason: "", outcome: "", q: "" })}
            >
              Clear filters
            </Button>
          )}
        </footer>
      )}
    </div>
  );
}
