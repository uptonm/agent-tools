import { textOf, type UnifiRecord } from "../../record";
import {
  byNumber,
  byText,
  type Collection,
  hasId,
  hasInName,
  hasName,
} from "./collection";

/** Local networks first, then internet connections, then VPNs. */
function rankOf(purpose: unknown): number {
  if (purpose === "corporate" || purpose === "guest") return 0;
  return purpose === "wan" ? 1 : 2;
}

function dhcpOf(network: UnifiRecord): string | null {
  if (network.dhcpd_enabled) {
    return `${textOf(network, "dhcpd_start")}-${textOf(network, "dhcpd_stop")}`;
  }
  return network.ip_subnet ? "off" : null;
}

export const networks: Collection = {
  path: "rest/networkconf",
  one: "network",
  key: "networks",
  row: (network) => ({
    name: textOf(network, "name"),
    purpose: network.purpose ?? null,
    vlan: network.vlan ?? null,
    subnet: network.ip_subnet ?? null,
    dhcp: dhcpOf(network),
    enabled: network.enabled ?? null,
  }),
  order: (a, b) =>
    rankOf(a.purpose) - rankOf(b.purpose) ||
    byNumber("vlan")(a, b) ||
    byText("name")(a, b),
  matches: [
    hasId,
    hasName,
    // Before part of a name, so "20" means VLAN 20 and not "Lab 2020".
    ({ vlan }, ref) => /^\d+$/.test(ref) && String(vlan) === ref,
    hasInName,
  ],
};
