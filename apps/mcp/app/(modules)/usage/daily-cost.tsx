import {
  type Bucket,
  grouped,
  type providerTotals,
  shortDay,
} from "../../../usage/totals";
import styles from "./page.module.css";

type Point = [number, number];

function curve([first, ...rest]: Point[]) {
  if (!first) return "";
  let [lastX, lastY] = first;
  let path = `${lastX} ${lastY}`;
  for (const [x, y] of rest) {
    const middle = (x + lastX) / 2;
    path += ` C${middle} ${lastY},${middle} ${y},${x} ${y}`;
    [lastX, lastY] = [x, y];
  }
  return path;
}

const WIDTH = 680;
const HEIGHT = 170;
const scale = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function DailyCost({
  days,
  rows,
  providers,
}: {
  days: string[];
  rows: Bucket[];
  providers: ReturnType<typeof providerTotals>;
}) {
  const series = providers.filter(({ total }) => total.costUsd > 0);
  const prices = grouped(rows, (row) => row.day);
  const highest = Math.max(
    0,
    ...days.map((day) =>
      (prices.get(day) ?? []).reduce((total, row) => total + row.costUsd, 0),
    ),
  );
  const rawStep = Math.max(0.01, highest / 4);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step =
    ([1, 2, 5, 10].find((tick) => tick * magnitude >= rawStep) ?? 10) *
    magnitude;
  const last = days.length - 1;
  const x = (index: number) => index / Math.max(last, 1);
  const points = (values: number[]): Point[] =>
    values.map((value, index) => [
      WIDTH * x(index),
      HEIGHT * (1 - value / (step * 4)),
    ]);
  const providerRows = grouped(rows, (row) => row.provider as string);
  let previous = days.map(() => 0);
  const layers = series.map(({ provider }) => {
    const costByDay = new Map<string, number>();
    for (const row of providerRows.get(provider.id) ?? []) {
      costByDay.set(row.day, (costByDay.get(row.day) ?? 0) + row.costUsd);
    }
    const current = days.map(
      (day, index) => (previous[index] ?? 0) + (costByDay.get(day) ?? 0),
    );
    const edge = curve(points(current));
    const bottom = curve(points(previous).reverse());
    previous = current;
    return { provider, edge, area: `M${edge} L${bottom} Z` };
  });
  const ticks = new Set(
    days.length <= 7 ? [0, 2, 4, last] : [0, 7, 14, 21, last],
  );
  return (
    <figure className={styles.daily}>
      <figcaption>
        <h3>Daily cost</h3>
        <span>USD</span>
      </figcaption>
      <div
        className={styles.chart}
        role="img"
        aria-label="Reported daily cost stacked by provider. Exact values are in the Day breakdown."
      >
        <ol className={styles.axisY} aria-hidden="true">
          {[4, 3, 2, 1, 0].map((tick) => (
            <li key={tick}>${scale.format(tick * step)}</li>
          ))}
        </ol>
        <div className={styles.plot} aria-hidden="true">
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            preserveAspectRatio="none"
          >
            {[0, 1, 2, 3, 4].map((tick) => (
              <line
                className={styles.gridLine}
                key={tick}
                x2={WIDTH}
                y1={(tick * HEIGHT) / 4}
                y2={(tick * HEIGHT) / 4}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {layers.map(({ provider, edge, area }) => (
              <g
                key={provider.id}
                style={{ color: `var(--${provider.color})` }}
              >
                <path className={styles.area} d={area} fill="currentColor" />
                <path
                  className={styles.edge}
                  d={`M${edge}`}
                  fill="none"
                  stroke="currentColor"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}
          </svg>
        </div>
        <ol className={styles.axisX} aria-hidden="true">
          {days.map(
            (day, index) =>
              ticks.has(index) && (
                <li key={day} style={{ left: `${100 * x(index)}%` }}>
                  {shortDay(day)}
                </li>
              ),
          )}
        </ol>
      </div>
      <ul className={styles.legend} aria-label="Chart series">
        {series.map(({ provider }) => (
          <li key={provider.id}>
            <span
              className={styles.dot}
              style={{ background: `var(--${provider.color})` }}
            />
            {provider.name}
          </li>
        ))}
      </ul>
    </figure>
  );
}
