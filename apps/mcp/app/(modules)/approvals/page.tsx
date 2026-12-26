import { requireOwner } from "../../../auth/clerk";
import { Inbox } from "./inbox";

export const metadata = { title: "Approvals" };

export default async function Approvals({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  return (
    <Inbox
      userId={await requireOwner()}
      showRequests={(await searchParams).view === "requests"}
    />
  );
}
