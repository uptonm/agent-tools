import { Icon } from "@agent-tools/design-kit";
import type { CSSProperties } from "react";
import { ProviderMark, providerOf } from "../../../design/worker-provider";
import {
  type Limits,
  type Plan,
  type PlanWindow,
  planIsStale,
} from "../../../usage/limits";
import { SnapshotAge } from "../snapshot-age";
import styles from "./page.module.css";

const MINUTE = 60_000;
const NEAR_LIMIT = 15;
const easternTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 2,
});
const asPercent = (value: number) => percent.format(value / 100);

function windowName({ kind, windowDurationMins }: PlanWindow) {
  if (kind === "weekly") return "Weekly";
  if (kind === "monthly") return "Monthly";
  if (!windowDurationMins)
    return kind === "session" ? "Session" : "Other window";
  if (windowDurationMins % 60 === 0) return `${windowDurationMins / 60}-hour`;
  return `${windowDurationMins}-minute`;
}

/** Compare quota consumption and elapsed time at the same snapshot. */
function evenPace(window: PlanWindow, checkedAt: number) {
  if (!window.resetsAt || !window.windowDurationMins) return undefined;
  const duration = window.windowDurationMins * MINUTE;
  const pace = 100 * (1 - (Date.parse(window.resetsAt) - checkedAt) / duration);
  return pace >= 0 && pace <= 100 ? pace : undefined;
}

function PlanWindowRow({
  window,
  checkedAt,
  now,
}: {
  window: PlanWindow;
  checkedAt: number;
  now: number;
}) {
  const { remainingPercent, resetsAt } = window;
  const name = windowName(window);
  const near = remainingPercent <= NEAR_LIMIT;
  const used = 100 - remainingPercent;
  const pace = evenPace(window, checkedAt);
  const atPace =
    pace === undefined ? undefined : `${asPercent(pace)} at even pace`;
  return (
    <li className={near ? `${styles.window} ${styles.near}` : styles.window}>
      <div className={styles.windowLabel}>
        <span>{name}</span>
        {resetsAt ? (
          <time className={styles.muted} dateTime={resetsAt}>
            {Date.parse(resetsAt) <= now && "Reset was "}
            {easternTime.format(new Date(resetsAt))}
          </time>
        ) : (
          <span className={styles.muted}>Reset time unavailable</span>
        )}
      </div>
      <div className={styles.windowMeter}>
        <div className={styles.meter}>
          <meter
            min={0}
            max={100}
            value={used}
            aria-label={`${name} plan use`}
            aria-valuetext={`${asPercent(used)} used${atPace ? `, ${atPace}` : ""}`}
          />
          {pace !== undefined && (
            <span
              aria-hidden="true"
              className={styles.paceMark}
              title={atPace}
              style={{ left: `${pace}%` }}
            />
          )}
        </div>
        <strong aria-hidden="true">{asPercent(used)}</strong>
      </div>
    </li>
  );
}

function CheckedAt({ at }: { at: string }) {
  return (
    <time dateTime={at} className={styles.checked}>
      <Icon name="history" size={13} />
      Checked {easternTime.format(new Date(at))} ET
    </time>
  );
}

function PlanRow({
  plan,
  showInstance,
  showCheckedAt,
  now,
}: {
  plan: Plan;
  showInstance: boolean;
  showCheckedAt: boolean;
  now: number;
}) {
  const provider = providerOf(plan.provider);
  const { windows, checkedAt, resetCredits } = plan;
  const left = Math.min(
    ...windows.map(({ remainingPercent }) => remainingPercent),
  );
  const remaining = Math.min(
    Date.parse(checkedAt) + 25_000 - now,
    ...windows.flatMap(({ resetsAt }) =>
      resetsAt ? [Date.parse(resetsAt) - now] : [],
    ),
  );
  const reset =
    provider.id === "claude" || provider.id === "codex"
      ? "banked reset"
      : "reset credit";
  return (
    <li
      className={styles.plan}
      style={{ "--provider": `var(--${provider.color})` } as CSSProperties}
    >
      <div className={styles.planHeading}>
        <ProviderMark provider={provider} />
        <strong className={styles.providerName}>{provider.name}</strong>
        {showInstance && (
          <span className={styles.muted}>{plan.instanceLabel}</span>
        )}
        {windows.length > 0 && (
          <span
            className={
              left <= NEAR_LIMIT
                ? `${styles.left} ${styles.warning}`
                : styles.left
            }
          >
            {asPercent(left)} left
          </span>
        )}
      </div>
      <SnapshotAge remaining={remaining}>
        <p className={styles.freshness}>
          <strong>Stale snapshot</strong>
        </p>
      </SnapshotAge>
      {showCheckedAt && (
        <p className={styles.freshness}>
          <CheckedAt at={checkedAt} />
        </p>
      )}
      {windows.length === 0 ? (
        <p className={styles.note}>No plan windows reported.</p>
      ) : (
        <ul className={styles.windows}>
          {windows.map((window, index) => (
            <PlanWindowRow
              // biome-ignore lint/suspicious/noArrayIndexKey: The relay strips window IDs. These rows have no client state.
              key={`${window.kind}-${index}`}
              window={window}
              checkedAt={Date.parse(checkedAt)}
              now={now}
            />
          ))}
        </ul>
      )}
      {resetCredits !== undefined && (
        <p className={styles.credits}>
          <Icon name="history" size={12} />
          {resetCredits} {reset}
          {resetCredits === 1 ? "" : "s"}
        </p>
      )}
    </li>
  );
}

function MissingLimits({
  status,
}: {
  status: Exclude<Limits["status"], "available">;
}) {
  switch (status) {
    case "setup":
      return (
        <p className={styles.note}>
          Plan limits need <a href="/home-connection">Home Connection</a> and a
          usage socket address in{" "}
          <a href="/connectors/t3-code">T3 Code settings</a>.
        </p>
      );
    case "address":
      return (
        <p className={styles.note}>
          Check the usage socket address in{" "}
          <a href="/connectors/t3-code">T3 Code settings</a>.
        </p>
      );
    case "update":
      return (
        <p className={styles.note}>
          Update <a href="/home-connection">Home Connection</a> to read plan
          limits.
        </p>
      );
    case "unavailable":
      return (
        <p className={styles.note}>
          The cached plan limits are unavailable. Check{" "}
          <a href="/home-connection">Home Connection</a> and the T3 Code usage
          service.
        </p>
      );
  }
}

/** Never bury a stale reading or near-limit warning in a closed panel. */
export function planSummary(result: Limits, now: number) {
  if (result.status !== "available")
    return { summary: "Limits unavailable", warning: true };
  const near = result.plans.filter((plan) =>
    plan.windows.some((window) => window.remainingPercent <= NEAR_LIMIT),
  ).length;
  const stale = result.plans.some(
    (plan) =>
      planIsStale(plan, now) || now - Date.parse(plan.checkedAt) >= 25_000,
  );
  const notes = [near && `${near} near limit`, stale && "Stale"].filter(
    Boolean,
  );
  return {
    summary:
      notes.join(" · ") ||
      `${result.plans.length} plan${result.plans.length === 1 ? "" : "s"}`,
    warning: Boolean(notes.length),
  };
}

export function PlanLimits({ result, now }: { result?: Limits; now: number }) {
  const plans = result?.status === "available" ? result.plans : [];
  const stamps = new Set(plans.map(({ checkedAt }) => checkedAt));
  const sharedTime = stamps.size === 1 ? plans[0]?.checkedAt : undefined;
  const counts = new Map<string, number>();
  for (const { provider } of plans) {
    const { id } = providerOf(provider);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const hasPace = plans.some((plan) =>
    plan.windows.some(
      (window) => evenPace(window, Date.parse(plan.checkedAt)) !== undefined,
    ),
  );
  return (
    <section className={styles.limits} aria-labelledby="usage-limits">
      <header className={styles.railHeader}>
        <h2 id="usage-limits">Plan limits</h2>
        {sharedTime && <CheckedAt at={sharedTime} />}
      </header>
      {!result ? (
        <p className={styles.note} role="status">
          Reading cached plan limits…
        </p>
      ) : result.status !== "available" ? (
        <MissingLimits status={result.status} />
      ) : plans.length === 0 ? (
        <p className={styles.note}>T3 Code returned no cached plan limits.</p>
      ) : (
        <>
          <div className={styles.limitKey}>
            <span>Reset times in ET</span>
            {hasPace && (
              <span>
                <i aria-hidden="true" /> Even pace
              </span>
            )}
          </div>
          <ul className={styles.rows}>
            {plans.map((plan) => (
              <PlanRow
                key={`${plan.provider}-${plan.instanceLabel}`}
                plan={plan}
                showInstance={
                  (counts.get(providerOf(plan.provider).id) ?? 0) > 1
                }
                showCheckedAt={!sharedTime}
                now={now}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
