import { Badge, Icon } from "@agent-tools/design-kit";
import { HEALTH_WINDOW_MS } from "../../../db/home-box-health";
import { TitledCard } from "../../../design/titled-card";
import type { Availability } from "../../../home-box/availability";
import type { Device } from "../../../home-box/devices";
import type { HomeBoxState } from "../../../home-box/state";
import { ago, lengthOf, shortDayOf } from "../../../server/time";
import { ServiceTile } from "../../../services/service-tile";
import { Name } from "../../untrusted";
import { pathOf } from "../connectors/draft";
import styles from "./overview.module.css";

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  hour: "2-digit",
  minute: "2-digit",
});
const clockAt = (at: number) => clock.format(at);

function elapsed(at: number) {
  const seconds = Math.max(0, Math.floor((Date.now() - at) / 1000));
  return seconds < 1
    ? "Just now"
    : seconds < 60
      ? `${seconds} sec ago`
      : ago(new Date(at));
}

function outageTime(at: number, now: number) {
  const date = new Date(at);
  return date.toISOString().slice(0, 10) ===
    new Date(now).toISOString().slice(0, 10)
    ? clockAt(at)
    : `${shortDayOf(date)}, ${clockAt(at)}`;
}

function HealthTimeline({
  history,
  now,
  showCurrentOutage,
}: {
  history: Availability;
  now: number;
  showCurrentOutage: boolean;
}) {
  const { periods, start, totals, uptime } = history;
  const percent = (duration: number) => (100 * duration) / HEALTH_WINDOW_MS;
  const measurement =
    uptime === null
      ? "No observations yet."
      : `${uptime.toFixed(2)}% uptime during observed periods.`;
  return (
    <figure className={styles.timeline}>
      <figcaption>
        <strong>Tunnel availability</strong>
        <span>Last 24 hours · UTC</span>
      </figcaption>
      <div
        className={styles.track}
        role="img"
        aria-label={`${measurement}${totals.unknown ? " The history has gaps." : ""}${showCurrentOutage ? " The tunnel is currently offline." : ""}`}
      >
        {periods.map(({ from, to, state }) => (
          <span
            key={from}
            className={styles[state]}
            style={{
              left: `${percent(from - start)}%`,
              width: `${percent(to - from)}%`,
            }}
          />
        ))}
        {showCurrentOutage && <span className={styles.currentOutage} />}
      </div>
      <div className={styles.axis} aria-hidden="true">
        <span>Yesterday, {clockAt(start)}</span>
        <span>Today, {clockAt(now)}</span>
      </div>
      <div className={styles.legend}>
        <span>
          <i className={styles.online} />
          Available
        </span>
        <span>
          <i className={styles.offline} />
          {totals.offline
            ? `${lengthOf(totals.offline)} offline`
            : showCurrentOutage
              ? "Offline now"
              : "Offline"}
        </span>
        {totals.unknown > 0 && (
          <span>
            <i className={styles.unknown} />
            No data
          </span>
        )}
      </div>
    </figure>
  );
}

export function ConnectionHealth({
  home,
  devices,
  history,
  now,
}: {
  home: HomeBoxState;
  devices: Device[];
  history: Availability;
  now: number;
}) {
  const { box, isOnline, isStarting, isUnfinished, roundTrip, health, at } =
    home;
  const isOffline = !isOnline && !isStarting && !isUnfinished;
  const current = health?.observations.at(-1);
  const downSince =
    isOffline && !box.machine.revokedAt
      ? current?.online === false
        ? current.since
        : at
      : null;
  const handshake = isOnline ? at : health?.lastHandshakeAt;
  const tone = isOnline ? "success" : isStarting ? "neutral" : "danger";

  return (
    <section
      className={styles.health}
      aria-label="Connection health"
      data-online={isOnline}
    >
      <header className={styles.summary}>
        <div className={styles.summaryTitle}>
          <h2>Connection health</h2>
          <Badge
            tone={tone}
            icon={isOnline ? "check" : isStarting ? undefined : "alert"}
          >
            {isOnline
              ? "Tunnel online"
              : isStarting
                ? "Opening tunnel"
                : "Tunnel offline"}
          </Badge>
        </div>
        <dl className={styles.stats}>
          <div>
            <dt>24h uptime</dt>
            <dd
              title={
                history.totals.unknown
                  ? "Calculated from observed periods"
                  : undefined
              }
            >
              {history.uptime === null ? "—" : `${history.uptime.toFixed(2)}%`}
            </dd>
          </div>
          <div>
            <dt>Last handshake</dt>
            <dd>{handshake == null ? "—" : elapsed(handshake)}</dd>
          </div>
          <div>
            <dt>Tunnel round trip</dt>
            <dd>{roundTrip === null ? "Unavailable" : `${roundTrip} ms`}</dd>
          </div>
        </dl>
      </header>
      <section className={styles.topology} aria-label="Connection path">
        <div className={styles.node}>
          <Icon name="cloud" size={16} color="text-muted" />
          <div>
            <strong>Agent Tools</strong>
            <span>Cloud · reachable</span>
          </div>
        </div>
        <div className={styles.hop}>
          <Badge
            tone={tone}
            icon={isOnline ? "lock" : isStarting ? undefined : "x"}
          >
            <span>
              {isOnline
                ? "Tunnel open"
                : downSince === null
                  ? isStarting
                    ? "Opening"
                    : "Unavailable"
                  : `Down since ${outageTime(downSince, now)}`}
            </span>
          </Badge>
        </div>
        <div className={`${styles.node} ${styles.machine}`}>
          <Icon name="server" size={16} color="text-muted" />
          <div>
            <strong>
              <Name text={box.machine.name} />
            </strong>
            <span>
              {isOnline
                ? "Machine reachable"
                : box.lastSeenAt
                  ? `Last seen ${elapsed(box.lastSeenAt.getTime()).toLowerCase()}`
                  : "Machine unreachable"}
            </span>
          </div>
        </div>
        <section className={styles.branches} aria-label="Local devices">
          {devices.length === 0 && (
            <p className={styles.emptyDevices}>No local devices connected</p>
          )}
          {devices.map(({ connector, unreachable, response }) => (
            <a
              key={connector.service}
              className={styles.device}
              href={pathOf(connector.service)}
            >
              <ServiceTile service={connector.service} size={24} />
              <strong>{connector.label}</strong>
              <span
                className={
                  response === null && !unreachable
                    ? styles.noAnswer
                    : undefined
                }
              >
                {unreachable
                  ? "Unreachable"
                  : response === null
                    ? "Not answering"
                    : `${response} ms`}
              </span>
            </a>
          ))}
        </section>
      </section>
      <HealthTimeline
        history={history}
        now={now}
        showCurrentOutage={downSince !== null}
      />
    </section>
  );
}

export function ConnectionEvents({
  history,
  machine,
  now,
}: {
  history: Availability;
  machine: string;
  now: number;
}) {
  return (
    <TitledCard title="Recent connection events" flush>
      {history.events.length === 0 ? (
        <p className={styles.empty}>
          No connection changes recorded in the last 24 hours.
        </p>
      ) : (
        <ol className={styles.events}>
          {history.events.map(({ at, online, offlineFor }) => (
            <li key={at}>
              <Icon
                name={online ? "check" : "x"}
                size={14}
                color={online ? "success" : "danger"}
              />
              <div>
                <strong>
                  {online ? "Tunnel reconnected" : "Tunnel stopped answering"}
                </strong>
                <p>
                  {online ? (
                    offlineFor === null ? (
                      "Checks are answering again."
                    ) : (
                      `Checks recovered after ${lengthOf(offlineFor)} offline.`
                    )
                  ) : (
                    <>
                      Agent Tools could no longer reach <Name text={machine} />.
                    </>
                  )}
                </p>
              </div>
              <time dateTime={new Date(at).toISOString()} title="UTC">
                {outageTime(at, now)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </TitledCard>
  );
}
