import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareContext } from "../connect";
import { isAtOrUnder } from "./names";
import { lines, type Plan, refuse } from "./plan";
import { findZone } from "./zones";

/** Clears what Cloudflare keeps of a site: some addresses, or all of the zone. */
export async function planPurge(
  { client }: CloudflareContext,
  zoneRef: string,
  addresses: readonly string[] | undefined,
): Promise<Plan> {
  const zone = await findZone(client, zoneRef);
  const other = addresses?.find(
    (each) => !isAtOrUnder(new URL(each).hostname, zone.name),
  );
  if (other) throw refuse(`${other} isn't in the zone ${zone.name}.`);
  return {
    description: lines(
      addresses
        ? `Would clear from Cloudflare's cache: ${addresses.join(", ")}`
        : `Would clear everything of ${zone.name} from Cloudflare's cache`,
      addresses
        ? undefined
        : "Until it has filled up again, every visitor's request goes to the site itself, which can be slow.",
    ),
    async apply() {
      await client
        .needing("cache.purge")
        .change(
          "POST",
          `/zones/${pathPart(zone.id)}/purge_cache`,
          addresses ? { files: addresses } : { purge_everything: true },
          z.unknown(),
        );
      return { zone: zone.name, purged: addresses ?? "everything" };
    },
  };
}
