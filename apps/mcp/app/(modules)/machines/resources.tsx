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
}: {
  readings: readonly Reading[] | undefined;
}) {
  const latest = readings?.at(-1);
  if (!latest || !readings)
    return <p className={styles.meta}>Resource readings unavailable</p>;
  const updated = latest.timestamp
    ? ago(new Date(latest.timestamp))
    : undefined;
  return (
    <div className={styles.resources} title={updated && `Sampled ${updated}`}>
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
            {readings.length > 1 && (
              <svg
                viewBox="0 0 100 32"
                preserveAspectRatio="none"
                aria-hidden="true"
                className={styles.trend}
              >
                <polyline points={points} vectorEffect="non-scaling-stroke" />
              </svg>
            )}
          </div>
        );
      })}
    </div>
  );
}
