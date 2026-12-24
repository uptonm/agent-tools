import type { UnifiContext } from "../context";
import { textOf, type UnifiRecord } from "../record";
import { findExactly } from "./collections/collection";
import { devices } from "./collections/devices";
import { portProfiles } from "./collections/profiles";
import { guardOwnPort } from "./own-path";
import { ALREADY, lines, type Plan, refuse } from "./plan";
import { findPort } from "./port-table";

/** What each port of a switch does. The controller keeps that in one list for the whole switch. */

type FoundPort = Awaited<ReturnType<typeof findPort>>;

const describePort = ({ name, port, equipment }: FoundPort) =>
  `port ${port.port} of ${name} (${port.name}), ${port.isUp ? `in use${equipment ? ` by ${equipment}` : ""}` : "nothing connected"}`;

/** Refuses a port that a switch is itself connected through, because UniFi couldn't undo it. */
async function guardPort(context: UnifiContext, found: FoundPort) {
  const { name, port } = found;
  const unsure = await guardOwnPort(context, found, port.port);
  if (port.isUplink) {
    throw refuse(
      `${name} is itself connected through port ${port.port}. A mistake there would take it off the network, where UniFi can't reach it to undo that.`,
    );
  }
  return unsure;
}

/** Changes one port's own settings and leaves those of the others alone. */
const changePort = (
  { client }: UnifiContext,
  { id, port }: FoundPort,
  changes: UnifiRecord,
) =>
  client.edit({ from: devices.path, to: "rest/device" }, id, (device) => {
    const all: UnifiRecord[] = Array.isArray(device.port_overrides)
      ? device.port_overrides
      : [];
    const isThis = ({ port_idx }: UnifiRecord) => port_idx === port.port;
    // Without a line of its own it follows its profile, so that goes along.
    const own = all.find(isThis) ?? {
      port_idx: port.port,
      ...(port.profileId && { portconf_id: port.profileId }),
    };
    return {
      port_overrides: [
        ...all.filter((each) => !isThis(each)),
        { ...own, ...changes },
      ],
    };
  });

export async function planPortPower(
  context: UnifiContext,
  ref: string,
  number: number,
  power: "on" | "off",
): Promise<Plan> {
  const found = await findPort(context.client, ref, number);
  const { mac, name, port } = found;
  const unsure = await guardPort(context, found);
  if (port.power === null) {
    throw refuse(`Port ${number} of ${name} can't give power.`);
  }
  if (port.power === power) throw refuse(ALREADY);
  return {
    description: lines(
      `Now: ${describePort(found)}, power ${port.power}${port.watts ? `, ${port.watts} W` : ""}`,
      power === "off"
        ? "Would change: power off, and what it powers stays off until it's turned on again"
        : "Would change: power on, for a device that asks for it",
      unsure,
    ),
    async apply() {
      await changePort(context, found, {
        poe_mode: power === "on" ? "auto" : "off",
      });
      return { device: name, mac, port: number, power, before: port.power };
    },
  };
}

export const NO_PROFILE = "none";

export async function planPortProfile(
  context: UnifiContext,
  ref: string,
  number: number,
  profileRef: string,
): Promise<Plan> {
  const { client } = context;
  const found = await findPort(client, ref, number);
  const { mac, name, port } = found;
  const unsure = await guardPort(context, found);
  const nameOf = (profile: UnifiRecord | undefined) =>
    profile ? textOf(profile, "name") : NO_PROFILE;
  const before = nameOf(
    (await client.list(portProfiles.path)).find(
      ({ _id }) => _id === port.profileId,
    ),
  );
  const profile =
    profileRef === NO_PROFILE
      ? undefined
      : await findExactly(client, portProfiles, profileRef);
  const id = profile ? textOf(profile, "_id") : "";
  if (id === port.profileId) throw refuse(ALREADY);
  const after = nameOf(profile);
  return {
    description: lines(
      `Now: ${describePort(found)}, profile ${before}`,
      `Would change: profile ${after}${profile?.poe_mode === "off" ? ", which gives no power" : ""}. What's connected may move to another network, or lose it`,
      unsure,
    ),
    async apply() {
      await changePort(context, found, { portconf_id: id });
      return { device: name, mac, port: number, profile: after, before };
    },
  };
}
