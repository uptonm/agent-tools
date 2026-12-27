import { Card, SectionHeader } from "@agent-tools/design-kit";
import { type Drain, progressOf } from "../../../../db/drains";
import { DRAIN_TIMEOUT_MS } from "../../../../db/fleet";
import { SubmitButton } from "../../../../design/submit-button";
import type { WorkerPlaces } from "../../../../machines/worker-machines";
import { ago, lengthOf } from "../../../../server/time";
import { drainWorkerMachine } from "../actions";
import { RefreshDrain } from "../refresh-drain";
import styles from "./detail.module.css";

type Event = {
  title: string;
  at?: Date | undefined;
  note?: string;
  timedOut?: boolean;
};

function eventsOf(drain: Drain, now: number): Event[] {
  const { startedAt, report, releasedAt } = drain;
  const { zero, timedOut, running, unavailable } = progressOf(drain, now);
  const observedAt = report?.observedAt
    ? new Date(report.observedAt)
    : undefined;
  const saved =
    report?.threads.filter(({ state }) => state === "checkpoint").length ?? 0;
  const deadline = new Date(startedAt.getTime() + DRAIN_TIMEOUT_MS);
  const events: Event[] = [
    { title: "Cordon and request checkpoints", at: startedAt },
  ];
  if (report && !unavailable && saved + running.length > 0) {
    events.push({
      title: `${saved} of ${saved + running.length} checkpoints saved`,
      at: observedAt,
    });
  }
  if (timedOut || (zero && observedAt && observedAt > deadline)) {
    events.push({
      title: "Checkpoint deadline passed",
      at: deadline,
      timedOut: true,
      note: releasedAt
        ? "The machine stayed cordoned until you chose Undrain."
        : "The machine stays cordoned until you choose Undrain.",
    });
  }
  if (zero) {
    events.push({
      title: "Drain complete · 0 running",
      at: observedAt,
      note: releasedAt
        ? "The machine stayed cordoned until you chose Undrain."
        : "The machine stays cordoned until you choose Undrain.",
    });
  } else if (!timedOut && !releasedAt) {
    events.push({
      title: "Checkpoint deadline",
      at: deadline,
      note: unavailable
        ? "Waiting for a complete worker inventory."
        : "Waiting for workers to save and stop.",
    });
  }
  if (releasedAt) events.push({ title: "Undrained", at: releasedAt });
  return events.sort(
    (a, b) =>
      (a.at?.getTime() ?? startedAt.getTime()) -
      (b.at?.getTime() ?? startedAt.getTime()),
  );
}

export function DrainTimeline({
  drain,
  machine,
}: {
  drain: Drain | undefined;
  machine: WorkerPlaces;
}) {
  const now = Date.now();
  const active = drain && !drain.releasedAt;
  const progress = drain ? progressOf(drain, now) : undefined;
  return (
    <section aria-label="Drain timeline">
      <SectionHeader title="Drain timeline" />
      <Card>
        {drain ? (
          <>
            {active && !progress?.zero && !progress?.timedOut && (
              <RefreshDrain />
            )}
            <ol className={styles.timeline}>
              {eventsOf(drain, now).map(({ title, at, note, timedOut }) => (
                <li key={title} data-timed-out={timedOut || undefined}>
                  {at ? (
                    <time dateTime={at.toISOString()} title={at.toUTCString()}>
                      {at.getTime() > now
                        ? `In ${lengthOf(at.getTime() - now)}`
                        : ago(at)}
                    </time>
                  ) : (
                    <span>Report</span>
                  )}
                  <div>
                    <strong>{title}</strong>
                    {note && <p>{note}</p>}
                  </div>
                </li>
              ))}
            </ol>
            {active && progress?.timedOut && (
              <form
                className={styles.checkProgress}
                action={drainWorkerMachine}
              >
                <input type="hidden" name="name" value={machine.name} />
                <input type="hidden" name="environment" value={machine.id} />
                <SubmitButton size="sm" working="Checking…">
                  Check progress
                </SubmitButton>
              </form>
            )}
          </>
        ) : (
          <p className={styles.meta}>No manual drain recorded.</p>
        )}
      </Card>
    </section>
  );
}
