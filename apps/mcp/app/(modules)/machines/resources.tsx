import { ago } from "../../../server/time";
import styles from "./fleet.module.css";
import type { Reading } from "./resource-readings";

const PRESSURE = 85;
const METRICS = [
  ["Memory", "memoryPct"],
  ["CPU", "cpuPct"],
  ["Disk", "diskPct"],
] as const;

const y = (value: number) => 30 - value * 0.28;

export function Resources({
  readings,
  history = false,
}: {
  readings: readonly Reading[] | undefined;
  history?: boolean;
}) {
  const latest = readings?.at(-1);
  if (!latest || !readings)
    return <p className={styles.meta}>Resource readings unavailable</p>;
  const updated = latest.timestamp
    ? ago(new Date(latest.timestamp))
    : undefined;
  return (
    <div className={styles.resources} data-history={history || undefined}>
      {METRICS.map(([label, key]) => {
        const value = latest[key];
        const points = readings
          .map(
            (reading, index) =>
              `${(index * 100) / Math.max(1, readings.length - 1)},${y(reading[key])}`,
          )
          .join(" ");
        return (
          <div
            key={key}
            className={styles.reading}
            data-high={value >= PRESSURE || undefined}
          >
            <span className={styles.metric}>
              <span>{label}</span>{" "}
              <strong>{Math.floor(value * 10) / 10}%</strong>
            </span>
            <meter
              min={0}
              max={100}
              value={value}
              high={PRESSURE}
              optimum={0}
              aria-label={label}
            />
            {(history || readings.length > 1) && (
              <svg
                viewBox="0 0 100 32"
                preserveAspectRatio="none"
                aria-hidden="true"
                className={styles.trend}
              >
                {history && (
                  <line
                    x1="0"
                    x2="100"
                    y1={y(PRESSURE)}
                    y2={y(PRESSURE)}
                    vectorEffect="non-scaling-stroke"
                    className={styles.threshold}
                  />
                )}
                <polyline points={points} vectorEffect="non-scaling-stroke" />
              </svg>
            )}
          </div>
        );
      })}
      {history && (
        <p className={styles.meta}>
          Past hour · 85% pressure line{updated && ` · Updated ${updated}`}
        </p>
      )}
    </div>
  );
}
