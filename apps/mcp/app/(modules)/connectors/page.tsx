import { Button } from "@agent-tools/design-kit";
import { requireOwner } from "../../../auth/clerk";
import { offeredConnectors } from "../../../calls/offered";
import { pickUpConnection } from "../../../connect/installed";
import { PageHeader } from "../../../design/page-header";
import { Connected } from "./connected";
import { listEntries } from "./entries";
import { readNotice } from "./notice";
import { NoticeAlert } from "./notice-alert";
import { readUsage } from "./usage";

export const metadata = { title: "Connectors" };

export default async function Connectors({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const notice = readNotice(userId, (await searchParams).notice);
  const offered = await offeredConnectors(userId);
  await Promise.all(offered.map((each) => pickUpConnection(userId, each)));
  const [entries, usageOf] = await Promise.all([
    listEntries(userId),
    readUsage(userId),
  ]);
  return (
    <>
      <PageHeader title="Connectors">
        <Button
          href="/connectors/add"
          icon="plus"
          aria-label="Add a connector"
        />
      </PageHeader>
      <Connected
        notice={notice && <NoticeAlert notice={notice} />}
        entries={entries.filter(({ isConnected }) => isConnected)}
        userId={userId}
        usageOf={usageOf}
      />
    </>
  );
}
