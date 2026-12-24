import type { CloudflareContext } from "../connect";
import { listAccounts } from "./accounts";
import { listZones } from "./zones";

/** Which accounts the sign-in reaches, and how many zones. */
export async function checkStatus({
  client,
}: CloudflareContext): Promise<Record<string, string | null>> {
  const [accounts, { zones, hasMore }] = await Promise.all([
    listAccounts(client),
    listZones(client, 50),
  ]);
  return {
    account: accounts.map(({ name }) => name).join(", ") || null,
    zones: `${zones.length}${hasMore ? "+" : ""} zone${zones.length === 1 ? "" : "s"}`,
  };
}
