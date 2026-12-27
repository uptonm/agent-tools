import { notFound } from "next/navigation";
import { requireOwner } from "../../../../auth/clerk";
import { QUIET_HOURS } from "../../../../db/devices";
import { Page } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { pushKeys } from "../../../../notify/keys";
import { SettingsContent } from "../controls";
import { deviceRows } from "../device-rows";

export const metadata = { title: "Devices & sound" };

export default async function NotificationSettings({
  searchParams,
}: {
  searchParams: Promise<{ repair?: string | string[] }>;
}) {
  const userId = await requireOwner();
  const keys = pushKeys();
  if (!keys) notFound();
  const [rows, { repair }] = await Promise.all([
    deviceRows(userId),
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
          publicKey={keys.publicKey}
          quietHours={QUIET_HOURS}
          repair={typeof repair === "string" ? repair : undefined}
        />
      </Page>
    </>
  );
}
