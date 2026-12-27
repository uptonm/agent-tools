import { requireOwner } from "../../../auth/clerk";
import { StreamOnOpen } from "../../../design/stream-on-open";
import { Operations } from "./operations";
import { Skeleton } from "./skeleton";

export const metadata = { title: "Activity" };

export default async function Activity({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Before anything is sent, so that whoever isn't the owner is turned away.
  await requireOwner();
  return (
    <StreamOnOpen fallback={<Skeleton />}>
      <Operations searchParams={searchParams} />
    </StreamOnOpen>
  );
}
