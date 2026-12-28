import { ago } from "../../../server/time";
import { SnapshotAge } from "../snapshot-age";
import styles from "./fleet.module.css";
import { HISTORY_MINUTES, type Reading } from "./resource-readings";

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
  const sampledAt = Date.parse(latest.timestamp ?? "");
  const updated = Number.isFinite(sampledAt)
    ? ago(new Date(sampledAt))
    : undefined;
  const now = Date.now();
  const duration = HISTORY_MINUTES * 60_000;
  const dated = readings.flatMap((reading) => {
    const time = Date.parse(reading.timestamp ?? "");
    return time >= now - duration && time <= now
      ? [{ reading, x: 100 * (1 - (now - time) / duration) }]
      : [];
  });
  const samples = history
    ? dated
    : readings.map((reading, index) => ({
        reading,
        x: (index * 100) / Math.max(1, readings.length - 1),
      }));
  const showHistory = history && samples.length > 1;
  return (
    <>
      <div className={styles.resources}>
        {METRICS.map(([label, key]) => {
          const value = latest[key];
          const points = samples
            .map(({ reading, x }) => `${x},${y(reading[key])}`)
            .join(" ");
          const gradient = `resource-pressure-${key}`;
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
              {samples.length > 1 && (
                <svg
                  viewBox="0 0 100 32"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className={styles.trend}
                  data-history={showHistory || undefined}
                >
                  {showHistory && (
                    <>
                      <defs>
                        <linearGradient
                          id={gradient}
                          gradientUnits="userSpaceOnUse"
                          x1="0"
                          x2="0"
                          y1="0"
                          y2="32"
                        >
                          <stop
                            offset={y(PRESSURE) / 32}
                            stopColor="var(--danger)"
                          />
                          <stop
                            offset={y(PRESSURE) / 32}
                            stopColor="var(--text-muted)"
                          />
                        </linearGradient>
                      </defs>
                      <line
                        className={styles.pressureLine}
                        x1="0"
                        x2="100"
                        y1={y(PRESSURE)}
                        y2={y(PRESSURE)}
                        vectorEffect="non-scaling-stroke"
                      />
                    </>
                  )}
                  <polyline
                    points={points}
                    vectorEffect="non-scaling-stroke"
                    style={
                      showHistory ? { stroke: `url(#${gradient})` } : undefined
                    }
                  />
                </svg>
              )}
            </div>
          );
        })}
        <span className={styles.sampleTime}>
          {updated ? (
            <>
              <SnapshotAge remaining={sampledAt + 25_000 - now}>
                Stale sample ·{" "}
              </SnapshotAge>
              Sampled {updated}
            </>
          ) : (
            "Sample time unavailable"
          )}
        </span>
      </div>
      {showHistory && (
        <div className={styles.historyAxis}>
          <span>{HISTORY_MINUTES} min ago</span>
          <span>{PRESSURE}% pressure line</span>
          <span>Now</span>
        </div>
      )}
    </>
  );
}
