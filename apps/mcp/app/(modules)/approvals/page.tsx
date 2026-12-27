import { requireOwner } from "../../../auth/clerk";
import { LoadingPage } from "../../../design/page-skeleton";
import { StreamOnOpen } from "../../../design/stream-on-open";
import { Inbox } from "./inbox";

export const metadata = { title: "Approvals" };

export default async function Approvals({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; type?: string }>;
}) {
  const [userId, { view, type }] = await Promise.all([
    requireOwner(),
    searchParams,
  ]);
  return (
    <StreamOnOpen fallback={<LoadingPage title="Approvals" />}>
      <Inbox filter={type} userId={userId} showRequests={view === "requests"} />
    </StreamOnOpen>
  );
}
