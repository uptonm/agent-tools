import { InlineAlert, InlineCode } from "@agent-tools/design-kit";
import { type Drain, progressOf } from "../../../db/drains";
import { Name } from "../../untrusted";
import styles from "./drain-report.module.css";
import { RefreshDrain } from "./refresh-drain";

export function DrainReport({
  drain,
  live = false,
}: {
  drain: Drain;
  live?: boolean;
}) {
  const { running, zero, timedOut, unavailable } = progressOf(drain);
  const { report, releasedAt } = drain;
  return (
    <div className={styles.report}>
      {live && !zero && !timedOut && !releasedAt && <RefreshDrain />}
      {zero ? (
        <p>Drained · 0 running</p>
      ) : (
        <InlineAlert
          tone="warning"
          title={
            unavailable
              ? timedOut
                ? "Drain timed out · Inventory incomplete"
                : "Inventory incomplete"
              : timedOut
                ? `Drain timed out · ${running.length} still to confirm`
                : releasedAt
                  ? "Drain ended early"
                  : `${running.length} still to confirm`
          }
        >
          {unavailable
            ? "Could not verify all threads on this machine. Check its connection."
            : "Check the threads below before disconnecting. Drain never forces them to stop."}
        </InlineAlert>
      )}
      {report?.threads.map(
        ({ id, name, reason, branch, commit, state }, index) => (
          <p key={id}>
            {index + 1}. <Name text={name} /> ·{" "}
            {timedOut && (state === "running" || state === "unresolved") && (
              <strong>Stuck · </strong>
            )}
            {reason}
            {branch && commit && (
              <>
                <br />
                <InlineCode>{branch}</InlineCode> at{" "}
                <InlineCode>{commit}</InlineCode>
              </>
            )}
          </p>
        ),
      )}
      {report && report.monitors.length > 0 && (
        <>
          <p>
            <strong>Re-arm after reconnecting</strong>
            <br />
            These watches and background tasks may stop when the machine goes
            offline.
          </p>
          {report.monitors.map((item) => (
            <p key={item}>
              <Name text={item} isWhole />
            </p>
          ))}
        </>
      )}
    </div>
  );
}
