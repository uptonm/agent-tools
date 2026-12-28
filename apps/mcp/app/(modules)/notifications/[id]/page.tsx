import { Button, Icon } from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import { QUIET_HOURS } from "../../../../db/devices";
import { mutedNotificationReasons } from "../../../../db/notification-sounds";
import {
  type NotificationEntry,
  nearbyNotifications,
  readNotification,
} from "../../../../db/notifications";
import {
  notificationDecisionSenders,
  notificationDecisionState,
} from "../../../../decisions/look";
import { SidePanel } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { retirement } from "../../../../inbox/terminal";
import { pushKeys } from "../../../../notify/keys";
import {
  deliveryOf,
  deviceOutcome,
  requestOf,
  titleOf,
} from "../../../../notify/log-entries";
import { quoted } from "../../../../notify/quoted";
import { durationOf } from "../../../../server/time";
import { Name, Untrusted } from "../../../untrusted";
import { activityTimeZone } from "../../activity/load";
import { livePage } from "../../live-page";
import { SettingsButton } from "../controls";
import { deviceRows } from "../device-rows";
import { Reason, Sender } from "../log";
import styles from "./detail.module.css";

export const metadata = { title: "Notification entry" };

function DeliveryTrace({
  entry,
  zone,
}: {
  entry: NotificationEntry;
  zone: string;
}) {
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeStyle: "medium",
    timeZone: zone,
  });
  const stamp = (date: Date) => (
    <time dateTime={date.toISOString()}>{clock.format(date)}</time>
  );

  return (
    <section className={styles.trace}>
      <h2>Delivery trace</h2>
      {entry.deliveries.length ? (
        <table>
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Device</th>
              <th scope="col">Event</th>
              <th scope="col">Latency</th>
            </tr>
          </thead>
          {entry.deliveries.map(
            ({ id, name, result, loud, attemptedAt, elapsedMs }) => {
              const started = attemptedAt ? new Date(attemptedAt) : undefined;
              const finished =
                started && elapsedMs !== undefined
                  ? new Date(started.getTime() + elapsedMs)
                  : undefined;
              return (
                <tbody key={id}>
                  {started && (
                    <tr>
                      <td>{stamp(started)}</td>
                      <th scope="rowgroup">
                        <Name text={name} />
                      </th>
                      <td>Send attempted</td>
                      <td>–</td>
                    </tr>
                  )}
                  <tr>
                    <td>{finished ? stamp(finished) : "–"}</td>
                    {started ? (
                      <td />
                    ) : (
                      <th scope="row">
                        <Name text={name} />
                      </th>
                    )}
                    <td data-result={result}>
                      {deviceOutcome[result]}
                      {result === "sent" &&
                        (loud ? " · With sound" : " · Silent")}
                    </td>
                    <td>
                      {elapsedMs !== undefined ? durationOf(elapsedMs) : "–"}
                    </td>
                  </tr>
                </tbody>
              );
            },
          )}
        </table>
      ) : (
        <p>No devices were enabled.</p>
      )}
      {entry.openedAt && <p>Opened at {stamp(entry.openedAt)}</p>}
    </section>
  );
}

function SoundDecision({ deliveries }: Pick<NotificationEntry, "deliveries">) {
  const delivered = deliveries.filter(({ result }) => result === "sent");
  const sounded = delivered.some(({ loud }) => loud);
  const muted = delivered.some(({ silence }) => silence === "muted");
  const recent = delivered.some(({ silence }) => silence === "recent");
  return (
    <div className={styles.soundDecision}>
      <span>
        <Icon name="bell" size={15} />{" "}
        <strong>
          {sounded ? "Sounded" : delivered.length ? "Silent" : "Not sent"}
        </strong>
      </span>
      {delivered.length === 0 && (
        <span>No device received this notification.</span>
      )}
      {muted && <span>Sound was off for this reason or device.</span>}
      {recent && (
        <span>
          A recent notification was still in its {QUIET_HOURS}-hour window.
        </span>
      )}
    </div>
  );
}

async function NotificationDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const userId = await requireOwner();
  const id = z.uuid().safeParse((await params).id).data;
  const keys = pushKeys();
  if (!id || !keys) notFound();
  const [entry, zone, nearby] = await Promise.all([
    readNotification({ userId, id }, notificationDecisionSenders),
    activityTimeZone(),
    nearbyNotifications(userId, id),
  ]);
  if (!entry) notFound();

  const hasFailure = entry.deliveries.some(({ result }) => result !== "sent");
  const [decision, rows] = await Promise.all([
    entry.requestId && !entry.approvalStatus
      ? notificationDecisionState(userId, entry.requestId)
      : undefined,
    hasFailure ? deviceRows(userId) : [],
  ]);
  const repair = rows.find(
    ({ id, isFailing }) =>
      isFailing &&
      entry.deliveries.some(
        (delivery) => delivery.id === id && delivery.result !== "sent",
      ),
  );
  const terminal =
    entry.requestId &&
    (decision?.withdrawn ||
      decision?.superseded ||
      decision?.expired ||
      entry.approvalStatus === "expired")
      ? await retirement(userId, entry.requestId)
      : undefined;
  const answered = entry.answered || decision?.answered === true;
  const waiting =
    entry.approvalStatus === "waiting" || decision?.waiting === true;
  const { outcome } = deliveryOf({
    ...entry,
    answered,
    withdrawn: decision?.withdrawn,
    superseded: decision?.superseded,
    expired: decision?.expired,
  });
  const delivered = entry.deliveries.filter(
    ({ result }) => result === "sent",
  ).length;
  const title = titleOf(entry);
  const sentAt = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: zone,
  }).format(entry.createdAt);
  const source = entry.requestId
    ? `/approvals/${entry.requestId}`
    : entry.path === "/tasks" || entry.path === "/rules"
      ? entry.path
      : undefined;

  return (
    <>
      <PageHeader
        title="Notification entry"
        parents={[{ label: "Notifications", href: "/notifications" }]}
      />
      <div className={styles.detail}>
        <header className={styles.heading}>
          <div>
            <Reason reason={entry.reason} />
            <time dateTime={entry.createdAt.toISOString()}>{sentAt}</time>
          </div>
          <h1>
            <Name text={title} isWhole />
          </h1>
          <div>
            <Sender entry={entry} />
            <span className={styles.outcome} data-outcome={outcome}>
              {outcome} · {delivered} of {entry.deliveries.length} delivered
            </span>
          </div>
          <SoundDecision deliveries={entry.deliveries} />
        </header>
        <div className={styles.delivery}>
          <section className={styles.message}>
            <h2>Message sent</h2>
            {entry.title !== title && (
              <p>
                <Name text={entry.title} isWhole />
              </p>
            )}
            <Untrusted
              whole
              text={`${entry.sentFrom ? `${quoted(entry.sentFrom, 40)} ` : ""}${entry.text}`}
            />
          </section>
          <DeliveryTrace entry={entry} zone={zone} />
        </div>
        <SidePanel title="Details">
          <div className={styles.rail}>
            <section>
              <h2>Source request</h2>
              {source ? (
                <>
                  <p>
                    <Name text={requestOf(entry)} />
                  </p>
                  {terminal && (
                    <p>
                      {outcome} · {terminal.actor.name} · {terminal.reason}
                    </p>
                  )}
                  {answered && <p>Answered</p>}
                  {!answered && waiting && <p>Waiting for you</p>}
                  <Button href={source} size="sm">
                    {source === "/rules"
                      ? "Open Rules and skills"
                      : source === "/tasks"
                        ? "Open Tasks"
                        : "Open request"}
                  </Button>
                </>
              ) : (
                <p>
                  {entry.reason === "test"
                    ? "Sent from Devices & sound."
                    : "No source request recorded."}
                </p>
              )}
            </section>
            <section>
              <h2>Devices at send time</h2>
              <dl>
                {entry.deliveries.map(({ id, name, result }) => (
                  <div key={id}>
                    <dt>
                      <Name text={name} />
                    </dt>
                    <dd data-result={result}>
                      {result === "ended" ? deviceOutcome.ended : "On"}
                    </dd>
                  </div>
                ))}
                {entry.disabledDevices?.map(({ id, name }) => (
                  <div key={id}>
                    <dt>
                      <Name text={name} />
                    </dt>
                    <dd>Off</dd>
                  </div>
                ))}
              </dl>
              {!entry.disabledDevices && (
                <p>Only devices counted for delivery were recorded.</p>
              )}
              {repair && (
                <SettingsButton
                  repair={repair.id}
                  settings={{
                    rows,
                    publicKey: keys.publicKey,
                    mutedReasons: await mutedNotificationReasons(userId),
                    quietHours: QUIET_HOURS,
                  }}
                >
                  Repair {repair.name} delivery
                </SettingsButton>
              )}
            </section>
          </div>
        </SidePanel>
        {(nearby.newer || nearby.older) && (
          <nav className={styles.nearby} aria-label="Nearby notifications">
            {nearby.newer && (
              <Button
                variant="ghost"
                size="sm"
                icon="chevron-left"
                href={`/notifications/${nearby.newer}`}
              >
                Newer entry
              </Button>
            )}
            {nearby.older && (
              <Button
                variant="ghost"
                size="sm"
                href={`/notifications/${nearby.older}`}
              >
                Older entry <Icon name="chevron-right" size={14} />
              </Button>
            )}
          </nav>
        )}
      </div>
    </>
  );
}

export default livePage("notifications", NotificationDetail);
