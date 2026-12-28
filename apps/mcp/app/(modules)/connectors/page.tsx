import { Button } from "@agent-tools/design-kit";
import { requireOwner } from "../../../auth/clerk";
import { offeredConnectors } from "../../../calls/offered";
import { pickUpConnection } from "../../../connect/installed";
import { listEntries } from "../../../connectors/entries";
import { PageHeader } from "../../../design/page-header";
import { PageSkeleton } from "../../../design/page-skeleton";
import { StreamOnOpen } from "../../../design/stream-on-open";
import { SearchShortcut } from "../guided-search";
import { livePage } from "../live-page";
import { Connected } from "./connected";
import { readNotice } from "./notice";
import { NoticeAlert } from "./notice-alert";

export const metadata = { title: "Connectors" };

async function Connectors({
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
        <SearchShortcut noun="connector" />
        <Button href="/connectors/add" icon="plus" size="sm">
          Add connector
        </Button>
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
  const entries = await currentEntries(userId);
  return (
    <Connected
      notice={notice && <NoticeAlert notice={notice} />}
      entries={entries.filter(({ isConnected }) => isConnected)}
      userId={userId}
    />
  );
}

export default livePage("connectors", Connectors, "Connector status");
