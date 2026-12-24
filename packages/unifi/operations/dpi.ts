import { pathPart } from "@agent-tools/internal";
import type { UnifiClient } from "../client";
import { textOf } from "../record";
import { getFromCollection } from "./collections/collection";
import { knownClients } from "./collections/devices";

/** Traffic per app, as deep packet inspection (DPI) counted it. */

export const getSiteDpi = async (client: UnifiClient) => ({
  stats: await client.list("stat/sitedpi"),
});

export async function getClientDpi(client: UnifiClient, ref: string) {
  const mac = textOf(await getFromCollection(client, knownClients, ref), "mac");
  return {
    mac,
    stats: await client.list(`stat/stadpi/${pathPart(mac)}`),
  };
}
