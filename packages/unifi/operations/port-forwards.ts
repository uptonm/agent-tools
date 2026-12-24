import { pathPart } from "@agent-tools/internal";
import type { UnifiContext } from "../context";
import { textOf, type UnifiRecord } from "../record";
import { findExactly } from "./collections/collection";
import { devices } from "./collections/devices";
import { portForwards } from "./collections/firewall";
import { isInSubnet } from "./collections/ip";
import { networks } from "./collections/network";
import { guardOwnAddress } from "./own-machine";
import { ALREADY, lines, type Plan, refuse } from "./plan";

/** Ports that the gateway passes on from the internet to a device at home. */

export const PROTOCOLS = ["tcp", "udp", "tcp_udp"] as const;

export interface PortForward {
  name: string;
  /** From the internet: "443" or "8000-8010". */
  port: string;
  to: string;
  /** The port on the device. The same one when missing. */
  toPort?: string | undefined;
  protocol: (typeof PROTOCOLS)[number];
}

export type PortForwardChanges = Partial<PortForward> & {
  state?: "on" | "off" | undefined;
};

const pathOf = (rule: UnifiRecord) =>
  `${portForwards.path}/${pathPart(textOf(rule, "_id"))}`;

function describe(rule: UnifiRecord): string {
  const from = textOf(rule, "src");
  const protocol = textOf(rule, "proto").replace("_", "+").toUpperCase();
  const to = `${textOf(rule, "fwd")}:${textOf(rule, "fwd_port") || textOf(rule, "dst_port")}`;
  // A rule can be limited to a list, which only UniFi shows.
  const who =
    rule.src_limiting_enabled === true || (from && from !== "any")
      ? `only ${from && from !== "any" ? from : "some addresses"}`
      : "anyone";
  return `${textOf(rule, "name")}: ${protocol} port ${textOf(rule, "dst_port")} from the internet to ${to}, for ${who}, ${rule.enabled === false ? "off" : "on"}`;
}

/** What a rule's ports are, as pairs of the first and the last. */
const rangesOf = (ports: string) =>
  ports.split(",").map((range) => {
    const [first = Number.NaN, last = first] = range.split("-").map(Number);
    return [first, last] as const;
  });

const overlaps = (one: string, other: string) =>
  rangesOf(one).some(([first, last]) =>
    rangesOf(other).some(([from, to]) => first <= to && from <= last),
  );

/** Another rule that is on and takes the same port. */
function findClash(rule: UnifiRecord, all: readonly UnifiRecord[]) {
  const isShared = (one: string, other: string) =>
    one === other || one === "tcp_udp" || other === "tcp_udp";
  return all.find(
    (each) =>
      each._id !== rule._id &&
      each.enabled !== false &&
      isShared(textOf(each, "proto"), textOf(rule, "proto")) &&
      overlaps(textOf(each, "dst_port"), textOf(rule, "dst_port")),
  );
}

/** Refuses to open what nobody should reach from the internet, and says what an approval should know. */
async function guard(
  context: UnifiContext,
  rule: UnifiRecord,
): Promise<string | undefined> {
  const { client } = context;
  const to = textOf(rule, "fwd");
  const unsure = await guardOwnAddress(context, to);
  const [allNetworks, equipment, all] = await Promise.all([
    client.list(networks.path),
    client.list(devices.path),
    client.list(portForwards.path),
  ]);
  const isGateway = allNetworks.some(
    (each) => textOf(each, "ip_subnet").split("/")[0] === to,
  );
  if (isGateway || equipment.some(({ ip }) => ip === to)) {
    throw refuse(
      `${to} is UniFi's own equipment, which nobody should reach from the internet.`,
    );
  }
  if (!allNetworks.some((each) => isInSubnet(to, textOf(each, "ip_subnet")))) {
    throw refuse(`${to} isn't in one of the networks at home.`);
  }
  const clash = rule.enabled === false ? undefined : findClash(rule, all);
  if (clash) {
    throw refuse(
      `Another port forward takes that port already: ${describe(clash)}.`,
    );
  }
  return unsure;
}

export async function planPortForward(
  context: UnifiContext,
  { name, port, to, toPort, protocol }: PortForward,
): Promise<Plan> {
  const rule: UnifiRecord = {
    name,
    enabled: true,
    pfwd_interface: "wan",
    src: "any",
    dst_port: port,
    fwd: to,
    fwd_port: toPort ?? port,
    proto: protocol,
    log: false,
  };
  const unsure = await guard(context, rule);
  return {
    description: lines(`Would create: ${describe(rule)}`, unsure),
    async apply() {
      await context.client.change("POST", portForwards.path, rule);
      return { created: portForwards.row(rule) };
    },
  };
}

function settle(
  rule: UnifiRecord,
  { state, name, port, to, toPort, protocol }: PortForwardChanges,
): UnifiRecord {
  const isSamePort =
    !textOf(rule, "fwd_port") || rule.fwd_port === rule.dst_port;
  return {
    ...(state && { enabled: state === "on" }),
    ...(name && { name }),
    ...(port && { dst_port: port }),
    ...(to && { fwd: to }),
    // It goes on leading to the same port as it comes in on.
    ...(port && isSamePort && { fwd_port: port }),
    ...(toPort && { fwd_port: toPort }),
    ...(protocol && { proto: protocol }),
  };
}

export async function planPortForwardUpdate(
  context: UnifiContext,
  ref: string,
  asked: PortForwardChanges,
): Promise<Plan> {
  const { client } = context;
  const rule = await findExactly(client, portForwards, ref);
  const changes = settle(rule, asked);
  const after = { ...rule, ...changes };
  if (Object.entries(changes).every(([key, value]) => rule[key] === value)) {
    throw refuse(ALREADY);
  }
  const ofNow = await guardOwnAddress(context, textOf(rule, "fwd"));
  // One that leads somewhere it never should can still be turned off.
  const onlyTurnsOff =
    changes.enabled === false && Object.keys(changes).length === 1;
  const unsure = onlyTurnsOff ? ofNow : await guard(context, after);
  return {
    description: lines(
      `Now: ${describe(rule)}`,
      `Would become: ${describe(after)}`,
      unsure,
    ),
    async apply() {
      await client.edit(
        { from: portForwards.path, to: portForwards.path },
        textOf(rule, "_id"),
        (current) => ({ ...current, ...changes }),
      );
      return { before: portForwards.row(rule), after: portForwards.row(after) };
    },
  };
}

export async function planPortForwardDeletion(
  context: UnifiContext,
  ref: string,
): Promise<Plan> {
  const { client } = context;
  const rule = await findExactly(client, portForwards, ref);
  const unsure = await guardOwnAddress(context, textOf(rule, "fwd"));
  return {
    description: lines(`Would delete: ${describe(rule)}`, unsure),
    async apply() {
      await client.change("DELETE", pathOf(rule));
      return { deleted: portForwards.row(rule) };
    },
  };
}
