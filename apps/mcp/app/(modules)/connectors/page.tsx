import { Button } from "@agent-tools/design-kit";
import { requireOwner } from "../../../auth/clerk";
import { offeredConnectors } from "../../../calls/offered";
import { pickUpConnection } from "../../../connect/installed";
import { PageHeader } from "../../../design/page-header";
import { PageSkeleton } from "../../../design/page-skeleton";
import { StreamOnOpen } from "../../../design/stream-on-open";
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
  const [userId, { notice }] = await Promise.all([
    requireOwner(),
    searchParams,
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
      <StreamOnOpen fallback={<PageSkeleton />}>
        <ConnectorList userId={userId} noticeValue={notice} />
      </StreamOnOpen>
    </>
  );
}

async function currentEntries(userId: string) {
  const offered = await offeredConnectors(userId);
  await Promise.all(offered.map((each) => pickUpConnection(userId, each)));
  return listEntries(userId);
}

async function ConnectorList({
  userId,
  noticeValue,
}: {
  userId: string;
  noticeValue: string | string[] | undefined;
}) {
  const notice = readNotice(userId, noticeValue);
  const [entries, usageOf] = await Promise.all([
    currentEntries(userId),
    readUsage(userId),
  ]);
  return (
    <Connected
      notice={notice && <NoticeAlert notice={notice} />}
      entries={entries.filter(({ isConnected }) => isConnected)}
      userId={userId}
      usageOf={usageOf}
    />
  );
}
