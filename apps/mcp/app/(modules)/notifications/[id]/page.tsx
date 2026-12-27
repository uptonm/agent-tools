import { Badge, Button, Icon } from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import { readNotification } from "../../../../db/notifications";
import { answeredDecisionIds } from "../../../../decisions/look";
import { PageHeader } from "../../../../design/page-header";
import { pushKeys } from "../../../../notify/keys";
import { quoted } from "../../../../notify/quoted";
import { Name, Untrusted } from "../../../untrusted";
import { activityTimeZone } from "../../activity/load";
import { deliveryOf, deviceOutcome, requestOf, titleOf } from "../entries";
import { Reason, Sender } from "../log";
import styles from "../log.module.css";

export const metadata = { title: "Notification" };

export default async function NotificationDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const userId = await requireOwner();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id || !pushKeys()) notFound();
  const [entry, zone] = await Promise.all([
    readNotification({ userId, id }),
    activityTimeZone(),
  ]);
  if (!entry) notFound();

  const answered =
    entry.answered ||
    (entry.requestId !== null &&
      (await answeredDecisionIds(userId, [entry.requestId])).has(
        entry.requestId,
      ));
  const { outcome, count, sounded } = deliveryOf({ ...entry, answered });
  const title = titleOf(entry);
  const sentAt = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: zone,
  }).format(entry.createdAt);
  const source =
    entry.path === "/tasks" || /^\/approvals\/[0-9a-f-]{36}$/.test(entry.path)
      ? entry.path
      : undefined;

  return (
    <>
      <PageHeader
        title="Notification"
        parents={[{ label: "Notifications", href: "/notifications" }]}
      />
      <div className={styles.detail}>
        <header className={styles.entryHeader}>
          <div>
            <Reason reason={entry.reason} />{" "}
            <time dateTime={entry.createdAt.toISOString()}>{sentAt}</time>
          </div>
          <h1>
            <Name text={title} />
          </h1>
          <div>
            <Badge
              tone={
                outcome === "Failed"
                  ? "danger"
                  : outcome === "Partial"
                    ? "warning"
                    : "neutral"
              }
            >
              {outcome} · {count}
            </Badge>
            <span className={styles.soundDecision}>
              <Icon name="bell" size={14} />
              {sounded ? "Sent with sound" : "Silent"}
            </span>
          </div>
        </header>
        <div className={styles.entryLayout}>
          <div>
            <section>
              <h2>Notification text</h2>
              <Untrusted
                text={`${entry.from ? `${quoted(entry.from, 40)} ` : ""}${entry.text}`}
              />
            </section>
            <section>
              <h2>Devices at send time</h2>
              {entry.deliveries.length ? (
                <ul className={styles.trace}>
                  {entry.deliveries.map(({ id, name, result, loud }) => (
                    <li key={id}>
                      <strong>
                        <Name text={name} />
                      </strong>
                      <span data-result={result}>{deviceOutcome[result]}</span>
                      <span>
                        {result === "sent"
                          ? loud
                            ? "With sound"
                            : "Silent"
                          : "–"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No devices were enabled.</p>
              )}
            </section>
          </div>
          <aside className={styles.source}>
            <h2>Source request</h2>
            <p>
              <Name text={requestOf(entry)} />
            </p>
            <Sender entry={entry} />
            {source && (
              <Button
                href={source}
                variant="raised"
                icon="arrow-right"
                size="sm"
              >
                {source === "/tasks" ? "Open Tasks" : "Read request"}
              </Button>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}
