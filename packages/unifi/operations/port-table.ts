import { refuse } from "@agent-tools/internal";
import type { UnifiClient } from "../client";
import { textOf, type UnifiRecord } from "../record";
import { devices } from "./collections/devices";
import { portProfiles } from "./collections/profiles";
import { type FoundDevice, findDevice } from "./find-device";
import { isSameMac } from "./find-one";

/** The ports of a switch or gateway, as they are now. */

export interface Port {
  readonly port: number;
  readonly name: string;
  readonly isUp: boolean;
  /** Leads to the rest of the network, and so to the controller. */
  readonly isUplink: boolean;
  /** "on" or "off", or null when it can't give power. */
  readonly power: "on" | "off" | null;
  /** Watts, as of now. */
  readonly watts: number | null;
  readonly profileId: string;
}

const recordsIn = (value: unknown): UnifiRecord[] =>
  Array.isArray(value)
    ? value.filter((each) => typeof each === "object" && each !== null)
    : [];

function powerOf(port: UnifiRecord): Port["power"] {
  if (port.port_poe !== true && port.poe_enable === undefined) return null;
  // `poe_enable` can also mean that something draws power now.
  return port.poe_mode === "off" ||
    (port.poe_mode === undefined && port.poe_enable === false)
    ? "off"
    : "on";
}

export function portsOf(device: UnifiRecord): Port[] {
  const uplink: UnifiRecord = Object(device.uplink);
  return recordsIn(device.port_table).flatMap((port) => {
    const { port_idx: number } = port;
    if (typeof number !== "number") return [];
    const watts = Number(port.poe_power);
    return {
      port: number,
      name: textOf(port, "name") || `Port ${number}`,
      isUp: port.up === true,
      isUplink: port.is_uplink === true || uplink.port_idx === number,
      power: powerOf(port),
      watts: port.poe_power !== undefined && watts >= 0 ? watts : null,
      profileId: textOf(port, "portconf_id"),
    };
  });
}

/** The access point or switch that is connected to a port. */
const equipmentOn = (
  equipment: readonly UnifiRecord[],
  mac: string,
  port: number,
) =>
  equipment.find((each) => {
    const uplink: UnifiRecord = Object(each.uplink);
    return (
      isSameMac(textOf(uplink, "uplink_mac"), mac) &&
      uplink.uplink_remote_port === port
    );
  });

export async function listPorts(client: UnifiClient, ref: string) {
  const { mac, name, device } = await findDevice(client, ref);
  const [profiles, equipment] = await Promise.all([
    client.list(portProfiles.path),
    client.list(devices.path),
  ]);
  return {
    device: name,
    mac,
    ports: portsOf(device).map(({ profileId, ...port }) => ({
      ...port,
      profile: profiles.find(({ _id }) => _id === profileId)?.name ?? null,
      connectedDevice: equipmentOn(equipment, mac, port.port)?.name ?? null,
    })),
  };
}

/** One port, with the device that it's on. */
export async function findPort(
  client: UnifiClient,
  ref: string,
  number: number,
): Promise<FoundDevice & { port: Port; equipment: string | undefined }> {
  const found = await findDevice(client, ref);
  const ports = portsOf(found.device);
  if (ports.length === 0) throw refuse(`${found.name} is not a switch.`);
  const port = ports.find((each) => each.port === number);
  if (!port) {
    throw refuse(`${found.name} has no port ${number}, only ${ports.length}.`);
  }
  const other = equipmentOn(await client.list(devices.path), found.mac, number);
  return { ...found, port, equipment: other && textOf(other, "name") };
}
