import { ToolError } from "@agent-tools/internal";
import type { UnifiClient } from "../client";
import { firstText, textOf, type UnifiRecord } from "../record";
import { getFromCollection } from "./collections/collection";
import { connectedClients, knownClients } from "./collections/devices";

export interface FoundClient {
  mac: string;
  name: string;
  record: UnifiRecord;
}

const show = (record: UnifiRecord): FoundClient => ({
  mac: textOf(record, "mac"),
  name: firstText(record, "name", "hostname", "mac"),
  record,
});

export const findConnected = async (client: UnifiClient, ref: string) =>
  show(await getFromCollection(client, connectedClients, ref));

/** A blocked client isn't connected, so this also looks among all known ones. */
export async function findKnown(client: UnifiClient, ref: string) {
  try {
    return await findConnected(client, ref);
  } catch (error) {
    if (!(error instanceof ToolError) || error.code !== "not_found") {
      throw error;
    }
  }
  return show(await getFromCollection(client, knownClients, ref));
}

/** "phone (aa:bb:cc:00:00:01)". Not where it is, because that changes by itself. */
export const describeClient = ({ mac, name, record }: FoundClient) =>
  `${name === mac ? mac : `${name} (${mac})`}${record.blocked === true ? ", blocked" : ""}`;
