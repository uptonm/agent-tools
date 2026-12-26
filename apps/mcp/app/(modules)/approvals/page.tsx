import { requireOwner } from "../../../auth/clerk";
import { LoadingPage } from "../../../design/page-skeleton";
import { StreamOnOpen } from "../../../design/stream-on-open";
import { Inbox } from "./inbox";

export const metadata = { title: "Approvals" };

export default async function Approvals({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const [userId, { view }] = await Promise.all([requireOwner(), searchParams]);
  return (
    <StreamOnOpen fallback={<LoadingPage title="Approvals" />}>
      <Inbox userId={userId} showRequests={view === "requests"} />
    </StreamOnOpen>
  );
}
