import { notFound } from "next/navigation";
import { requireOwner } from "../../../../auth/clerk";
import { QUIET_HOURS } from "../../../../db/devices";
import { mutedNotificationReasons } from "../../../../db/notification-sounds";
import { Page } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { pushKeys } from "../../../../notify/keys";
import { livePage } from "../../live-page";
import { SettingsContent } from "../controls";
import { deviceRows } from "../device-rows";

export const metadata = { title: "Devices & sound" };

async function NotificationSettings({
  searchParams,
}: {
  searchParams: Promise<{ repair?: string | string[] }>;
}) {
  const userId = await requireOwner();
  const keys = pushKeys();
  if (!keys) notFound();
  const [rows, mutedReasons, { repair }] = await Promise.all([
    deviceRows(userId),
    mutedNotificationReasons(userId),
    searchParams,
  ]);
  return (
    <>
      <PageHeader
        title="Devices & sound"
        parents={[{ label: "Notifications", href: "/notifications" }]}
      />
      <Page>
        <SettingsContent
          rows={rows}
          mutedReasons={mutedReasons}
          publicKey={keys.publicKey}
          quietHours={QUIET_HOURS}
          repair={typeof repair === "string" ? repair : undefined}
        />
      </Page>
    </>
  );
}

export default livePage("notifications", NotificationSettings);
