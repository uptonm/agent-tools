import { notFound } from "next/navigation";
import { requireOwner } from "../../../auth/clerk";
import { QUIET_HOURS } from "../../../db/devices";
import { mutedNotificationReasons } from "../../../db/notification-sounds";
import { LOG_SIZE, listNotifications } from "../../../db/notifications";
import { notificationDecisionSenders } from "../../../decisions/look";
import { PageHeader } from "../../../design/page-header";
import { pushKeys } from "../../../notify/keys";
import { withDecisionAnswers } from "../../../notify/log-answers";
import { selectedFilters } from "../../../notify/log-entries";
import { activityTimeZone } from "../activity/load";
import { livePage } from "../live-page";
import { Health } from "./controls";
import { deviceRows } from "./device-rows";
import { NotificationLog } from "./log";

export const metadata = { title: "Notifications" };

async function Notifications({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const keys = pushKeys();
  if (!keys) notFound();
  const [rows, mutedReasons, entries, zone, params] = await Promise.all([
    deviceRows(userId),
    mutedNotificationReasons(userId),
    listNotifications(userId, notificationDecisionSenders),
    activityTimeZone(),
    searchParams,
  ]);
  return (
    <>
      <PageHeader title="Notifications" />
      <NotificationLog
        entries={await withDecisionAnswers(userId, entries)}
        initial={selectedFilters(params)}
        health={
          <Health
            rows={rows}
            mutedReasons={mutedReasons}
            publicKey={keys.publicKey}
            quietHours={QUIET_HOURS}
          />
        }
        zone={zone}
        now={Date.now()}
        limit={LOG_SIZE}
      />
    </>
  );
}

export default livePage("notifications", Notifications);
