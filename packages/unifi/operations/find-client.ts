import { ToolError } from "@agent-tools/internal";
import type { UnifiClient } from "../client";
import { firstText, textOf, type UnifiRecord } from "../record";
import { getFromCollection } from "./collections/collection";
import { connectedClients, knownClients } from "./collections/devices";

export interface FoundClient {
  mac: string;
  name: string;
  isConnected: boolean;
  record: UnifiRecord;
}

const show = (record: UnifiRecord, isConnected: boolean): FoundClient => ({
  mac: textOf(record, "mac"),
  name: firstText(record, "name", "hostname", "mac"),
  isConnected,
  record,
});

export const findConnected = async (client: UnifiClient, ref: string) =>
  show(await getFromCollection(client, connectedClients, ref), true);

/** A blocked client isn't connected, so this also looks among all known ones. */
export async function findKnown(client: UnifiClient, ref: string) {
  try {
    return await findConnected(client, ref);
  } catch (error) {
    if (!(error instanceof ToolError) || error.code !== "not_found") {
      throw error;
    }
  }
  return show(await getFromCollection(client, knownClients, ref), false);
}

/** "phone (aa:bb:cc:00:00:01), connected at 10.0.20.9". */
export function describeClient({
  mac,
  name,
  isConnected,
  record,
}: FoundClient) {
  const ip = textOf(record, "ip");
  const state = isConnected
    ? `connected${ip && ` at ${ip}`}`
    : record.blocked === true
      ? "blocked"
      : "not connected";
  return `${name === mac ? mac : `${name} (${mac})`}, ${state}`;
}
