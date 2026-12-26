import type { UnifiContext } from "../../context";
import { textOf, type UnifiRecord } from "../../record";
import { ipToNumber, isInSubnet } from "../collections/ip";
import { isSameMac, isSameText } from "../find-one";
import { guardOwnMachine } from "../own-machine";
import {
  type Filter,
  isBlocking,
  type Policy,
  type Side,
  type Site,
} from "./policies";

/** Whether a policy decides about traffic of the machine at home. */

interface Machine {
  mac: string;
  ip: string;
  /** Undefined when the site has no network by that name. */
  networkId: string | undefined;
}

function machineOf(connection: UnifiRecord, { networks }: Site): Machine {
  const name = textOf(connection, "network");
  const ip = textOf(connection, "ip");
  const network =
    networks.find((each) => isSameText(each.name, name)) ??
    networks.find(({ subnet }) => isInSubnet(ip, subnet));
  return { mac: textOf(connection, "mac"), ip, networkId: network?.id };
}

type Address = NonNullable<
  NonNullable<Filter["ipAddressFilter"]>["items"]
>[number];

/** Undefined for an address of a kind that can't be compared, such as IPv6. */
function covers(ip: string, { value, start, stop }: Address) {
  const own = ipToNumber(ip);
  const [first, last] = [start ?? value ?? "", stop ?? value ?? ""];
  if (own === null) return undefined;
  if (first.includes("/")) {
    return ipToNumber(first.split("/")[0] ?? "") === null
      ? undefined
      : isInSubnet(ip, first);
  }
  const [from, to] = [ipToNumber(first), ipToNumber(last)];
  return from === null || to === null ? undefined : from <= own && own <= to;
}

function matchesFilter(filter: Filter, { mac, ip, networkId }: Machine) {
  const { ipAddressFilter, networkFilter, macAddressFilter } = filter;
  if (ipAddressFilter?.items) {
    const answers = ipAddressFilter.items.map((item) => covers(ip, item));
    if (answers.includes(undefined)) return true;
    return answers.includes(true) !== (ipAddressFilter.matchOpposite === true);
  }
  if (networkFilter) {
    const isListed = networkFilter.networkIds.some((id) => id === networkId);
    return isListed !== (networkFilter.matchOpposite === true);
  }
  if (typeof macAddressFilter === "object" && macAddressFilter) {
    return macAddressFilter.macAddresses.some((each) => isSameMac(each, mac));
  }
  // Ports, countries, apps and names don't say who it's about.
  return true;
}

function matches(side: Side, machine: Machine, { zones }: Site): boolean {
  const zone = zones.find(({ id }) => id === side.zoneId);
  if (!zone?.networkIds.some((id) => id === machine.networkId)) return false;
  return !side.trafficFilter || matchesFilter(side.trafficFilter, machine);
}

/** Whether a side is about this one machine, and not about a whole network. */
const names = ({ trafficFilter }: Side, { mac, ip }: Machine) => {
  const { ipAddressFilter, macAddressFilter } = trafficFilter ?? {};
  const macs =
    typeof macAddressFilter === "string"
      ? [macAddressFilter]
      : (macAddressFilter?.macAddresses ?? []);
  return (
    (ipAddressFilter?.items ?? []).some(({ value }) => value === ip) ||
    macs.some((each) => isSameMac(each, mac))
  );
};

/** Whether it also decides about answers, on a connection that the other side opened. */
const includesAnswers = ({ connectionStateFilter }: Policy) =>
  !connectionStateFilter || connectionStateFilter.includes("ESTABLISHED");

export function touchesOwnTraffic(
  connection: UnifiRecord,
  policy: Policy,
  site: Site,
  becomes: "on" | "off",
): boolean | undefined {
  const machine = machineOf(connection, site);
  const { source, destination } = policy;
  if ([source, destination].some((side) => names(side, machine))) return true;
  if (isBlocking(policy) !== (becomes === "on")) return false;
  if (!machine.networkId) return undefined;
  return (
    matches(source, machine, site) ||
    (includesAnswers(policy) && matches(destination, machine, site))
  );
}

/**
 * Refuses a policy that could stop the machine at home, once it's on or once
 * it's gone: it has to reach the internet, the controller and the other
 * devices, and get their answers. Nothing has to reach it first.
 */
export function guardOwnTraffic(
  context: UnifiContext,
  policy: Policy,
  site: Site,
  becomes: "on" | "off",
): Promise<string | undefined> {
  return guardOwnMachine(
    context,
    `The rule ${policy.name} is about the machine at home`,
    (connection) => touchesOwnTraffic(connection, policy, site, becomes),
  );
}
