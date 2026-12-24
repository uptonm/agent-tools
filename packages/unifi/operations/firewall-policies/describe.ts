import type { Filter, Policy, Side, Site } from "./policies";

const ANY = "anything";

function rangeOf({
  value,
  start,
  stop,
}: {
  value?: string | number | null | undefined;
  start?: string | number | null | undefined;
  stop?: string | number | null | undefined;
}): string {
  return value == null ? `${start ?? ""}-${stop ?? ""}` : String(value);
}

const allBut = (isOpposite: boolean | null | undefined, text: string) =>
  isOpposite ? `all but ${text}` : text;

function describeWho(filter: Filter, { networks }: Site): string | undefined {
  const { ipAddressFilter, networkFilter, macAddressFilter } = filter;
  if (ipAddressFilter) {
    const { items, matchOpposite } = ipAddressFilter;
    const text = items?.map(rangeOf).join(", ") ?? "a list of addresses";
    return allBut(matchOpposite, text);
  }
  if (networkFilter) {
    const names = networkFilter.networkIds.map(
      (id) => networks.find((each) => each.id === id)?.name ?? id,
    );
    return allBut(networkFilter.matchOpposite, names.join(", "));
  }
  if (typeof macAddressFilter === "object" && macAddressFilter) {
    return macAddressFilter.macAddresses.join(", ");
  }
  return filter.type === "PORT"
    ? undefined
    : `a filter of the kind ${filter.type.toLowerCase().replaceAll("_", " ")}`;
}

/** "Internal (10.0.20.0/24) port 445". */
function describeSide({ zoneId, trafficFilter }: Side, site: Site): string {
  const zone = site.zones.find(({ id }) => id === zoneId)?.name ?? zoneId;
  if (!trafficFilter) return `${ANY} in ${zone}`;
  const { portFilter, macAddressFilter } = trafficFilter;
  const who = describeWho(trafficFilter, site) ?? ANY;
  const device =
    typeof macAddressFilter === "string" ? ` with ${macAddressFilter}` : "";
  const ports = portFilter
    ? ` port ${allBut(portFilter.matchOpposite, portFilter.items?.map(rangeOf).join(", ") ?? "in a list")}`
    : "";
  return `${who}${device} in ${zone}${ports}`;
}

function protocolOf({ ipProtocolScope }: Policy): string {
  const filter = ipProtocolScope?.protocolFilter;
  if (!filter) return "any protocol";
  const name =
    filter.protocol?.name ?? filter.preset?.name ?? filter.protocolNumber;
  return allBut(
    filter.matchOpposite,
    String(name ?? "unknown").replace("_", "+"),
  );
}

/** Undefined for all traffic, also what answers to a connection that the other side opened. */
const statesOf = ({ connectionStateFilter }: Policy) =>
  connectionStateFilter && !connectionStateFilter.includes("ESTABLISHED")
    ? "new connections only"
    : undefined;

export function describePolicy(policy: Policy, site: Site): string {
  const { name, action, source, destination, enabled } = policy;
  const verb = `${action.type.charAt(0)}${action.type.slice(1).toLowerCase()}`;
  const traffic = [protocolOf(policy), statesOf(policy)]
    .filter(Boolean)
    .join(", ");
  return `${name}: ${verb.toLowerCase()} ${describeSide(source, site)} → ${describeSide(destination, site)}, ${traffic}, ${enabled ? "on" : "off"}`;
}

export const showPolicy = (policy: Policy, site: Site) => ({
  id: policy.id ?? null,
  name: policy.name,
  enabled: policy.enabled,
  action: policy.action.type.toLowerCase(),
  from: describeSide(policy.source, site),
  to: describeSide(policy.destination, site),
  traffic: protocolOf(policy),
  newConnectionsOnly: Boolean(statesOf(policy)),
  index: policy.index ?? null,
  madeBy: policy.metadata?.origin?.toLowerCase().replaceAll("_", " ") ?? null,
});
