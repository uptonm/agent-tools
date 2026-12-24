import { refuse } from "@agent-tools/internal";
import type { UnifiRecord } from "../../record";
import { findByName } from "../find-official";
import type { Site } from "./policies";

/** A new policy as the API takes it, from plain names, addresses and ports. */

export const ACTIONS = ["allow", "block", "reject"] as const;
export const PROTOCOLS = ["any", "tcp", "udp", "tcp_udp", "icmp"] as const;

export interface NewPolicy {
  name: string;
  action: (typeof ACTIONS)[number];
  fromZone: string;
  toZone: string;
  /** Names of networks, or IPv4 addresses and subnets. Everything in the zone when missing. */
  from?: readonly string[] | undefined;
  to?: readonly string[] | undefined;
  ports?: readonly string[] | undefined;
  protocol?: (typeof PROTOCOLS)[number] | undefined;
}

const IS_ADDRESS = /^[\d.]+(\/\d+)?$/;

/** Networks by name, or addresses. The API has no way to take both on one side. */
function filterOf(
  who: readonly string[] | undefined,
  zone: Site["zones"][number],
  { networks }: Site,
): UnifiRecord | undefined {
  if (!who?.length) return undefined;
  const addresses = who.filter((each) => IS_ADDRESS.test(each));
  if (addresses.length === who.length) {
    return {
      type: "IP_ADDRESS",
      ipAddressFilter: {
        type: "IP_ADDRESSES",
        matchOpposite: false,
        items: addresses.map((value) => ({
          type: value.includes("/") ? "SUBNET" : "IP_ADDRESS",
          value,
        })),
      },
    };
  }
  if (addresses.length > 0) {
    throw refuse(
      "One side takes names of networks or addresses, and not both. Make two policies.",
    );
  }
  const here = networks.filter(({ id }) => zone.networkIds.includes(id));
  return {
    type: "NETWORK",
    networkFilter: {
      matchOpposite: false,
      networkIds: who.map(
        (name) => findByName(`network in the zone ${zone.name}`, here, name).id,
      ),
    },
  };
}

const portFilterOf = (ports: readonly string[]) => ({
  type: "PORTS",
  matchOpposite: false,
  items: ports.map((port) => {
    const [start = 0, stop] = port.split("-").map(Number);
    return stop === undefined
      ? { type: "PORT_NUMBER", value: start }
      : { type: "PORT_NUMBER_RANGE", start, stop };
  }),
});

function sideOf(
  zoneRef: string,
  who: readonly string[] | undefined,
  ports: readonly string[] | undefined,
  site: Site,
): UnifiRecord {
  const zone = findByName("firewall zone", site.zones, zoneRef);
  const filter = filterOf(who, zone, site);
  const portFilter = ports?.length ? portFilterOf(ports) : undefined;
  if (!filter && !portFilter) return { zoneId: zone.id };
  return {
    zoneId: zone.id,
    trafficFilter: {
      type: "PORT",
      ...filter,
      ...(portFilter && { portFilter }),
    },
  };
}

/** The API has a preset for TCP and UDP together, and names for the others. */
function protocolFilterOf(protocol: NonNullable<NewPolicy["protocol"]>) {
  if (protocol === "any") return undefined;
  return protocol === "tcp_udp"
    ? { type: "PRESET", preset: { name: "TCP_UDP" } }
    : {
        type: "NAMED_PROTOCOL",
        matchOpposite: false,
        protocol: { name: protocol.toUpperCase() },
      };
}

export function buildPolicy(input: NewPolicy, site: Site): UnifiRecord {
  const { name, action, from, to, ports, fromZone, toZone } = input;
  const protocol = input.protocol ?? (ports?.length ? "tcp_udp" : "any");
  if (ports?.length && (protocol === "any" || protocol === "icmp")) {
    throw refuse("Only TCP and UDP have ports.");
  }
  const protocolFilter = protocolFilterOf(protocol);
  const hasAddress = [from, to].some((who) =>
    who?.some((each) => IS_ADDRESS.test(each)),
  );
  return {
    name,
    enabled: true,
    action:
      action === "allow"
        ? { type: "ALLOW", allowReturnTraffic: true }
        : { type: action.toUpperCase() },
    source: sideOf(fromZone, from, undefined, site),
    destination: sideOf(toZone, to, ports, site),
    ipProtocolScope: {
      // The addresses that this takes are IPv4, and so is ICMP by that name.
      ipVersion: hasAddress || protocol === "icmp" ? "IPV4" : "IPV4_AND_IPV6",
      ...(protocolFilter && { protocolFilter }),
    },
    // Without this it would also stop answers to what the other side opened.
    ...(action !== "allow" && { connectionStateFilter: ["NEW", "INVALID"] }),
    loggingEnabled: false,
  };
}
