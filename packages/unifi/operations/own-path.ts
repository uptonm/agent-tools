import type { UnifiContext } from "../context";
import { textOf, type UnifiRecord } from "../record";
import { devices } from "./collections/devices";
import { isSameMac } from "./find-one";
import { findOwnConnections, guardOwnMachine } from "./own-machine";
import { portsOf } from "./port-table";

/** What's between the machine at home and the gateway. */

interface Step {
  /** An access point, a switch or the gateway. */
  mac: string;
  /** Its ports that the traffic goes through. Empty for Wi-Fi, and undefined when UniFi doesn't say. */
  ports: number[] | undefined;
}

const portIn = (value: unknown, isWireless: boolean) => {
  if (typeof value === "number") return [value];
  return isWireless ? [] : undefined;
};

/** Where a machine is connected, and everything above that. */
function pathUp(
  connection: UnifiRecord,
  equipment: readonly UnifiRecord[],
): Step[] {
  const isWireless = connection.is_wired === false;
  const steps: Step[] = [];
  let mac = textOf(connection, isWireless ? "ap_mac" : "sw_mac");
  let ports = portIn(connection.sw_port, isWireless);
  // Stops at a device that was there before, if two of them name each other.
  while (mac && !steps.some((step) => isSameMac(step.mac, mac))) {
    const at = mac;
    const device = equipment.find((each) => isSameMac(textOf(each, "mac"), at));
    const uplinks = portsOf(device ?? {}).filter(({ isUplink }) => isUplink);
    steps.push({
      mac,
      ports: ports && [...ports, ...uplinks.map(({ port }) => port)],
    });
    const uplink: UnifiRecord = Object(device?.uplink);
    mac = textOf(uplink, "uplink_mac");
    ports = portIn(uplink.uplink_remote_port, uplink.type === "wireless");
  }
  return steps;
}

/** Refuses a change to a port that the machine at home needs. Returns what to add to the preview. */
export async function guardOwnPort(
  context: UnifiContext,
  { mac, name }: { mac: string; name: string },
  port: number,
): Promise<string | undefined> {
  const equipment = await context.client.list(devices.path);
  return guardOwnMachine(
    context,
    `Port ${port} of ${name} leads to the machine at home`,
    (connection) => {
      const path = pathUp(connection, equipment);
      const step = path.find((each) => isSameMac(each.mac, mac));
      if (step) return step.ports?.includes(port);
      return path.length === 0 ? undefined : false;
    },
  );
}

/** What to add to the preview when a device is about to go offline for a while. */
export async function warnOwnPath(
  context: UnifiContext,
  mac: string,
): Promise<string | undefined> {
  const [equipment, connections] = await Promise.all([
    context.client.list(devices.path),
    findOwnConnections(context),
  ]);
  const isOnPath = connections.some((connection) =>
    pathUp(connection, equipment).some((step) => isSameMac(step.mac, mac)),
  );
  return isOnPath
    ? "The machine at home is connected through it, so nothing at home can be reached until it's back."
    : undefined;
}
