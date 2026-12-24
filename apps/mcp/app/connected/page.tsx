import { redirect } from "next/navigation";
import { requireOwner } from "../../auth/clerk";
import { GoOn } from "./go-on";
import { readGoOn } from "./go-on-path";

export const metadata = { title: "Connected" };

/** Between a service's own page and ours, for a service that wants the browser back first. */
export default async function ConnectedPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const goOn = readGoOn(userId, (await searchParams).to);
  if (!goOn) redirect("/connectors");
  return <GoOn {...goOn} />;
}
