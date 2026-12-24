import type { UnifiClient } from "../client";
import { firstText, textOf, type UnifiRecord } from "../record";
import { getFromCollection } from "./collections/collection";
import { devices } from "./collections/devices";

export interface FoundDevice {
  id: string;
  mac: string;
  name: string;
  device: UnifiRecord;
}

export async function findDevice(
  client: UnifiClient,
  ref: string,
): Promise<FoundDevice> {
  const device = await getFromCollection(client, devices, ref);
  return {
    id: textOf(device, "_id"),
    mac: textOf(device, "mac"),
    name: firstText(device, "name", "mac"),
    device,
  };
}
