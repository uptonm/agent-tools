import type { UnifiClient } from "../../client";
import { firstText, textOf, type UnifiRecord } from "../../record";
import { isPartOf, isSameMac, isSameText } from "../find-one";
import { byNumber, type Collection } from "./collection";
import { ipToNumber, isInSubnet } from "./ip";
import { networks } from "./network";

/** The controller keeps the address after somebody has turned it off. */
export const isReservation = (user: UnifiRecord) =>
  user.use_fixedip === true ||
  (user.use_fixedip !== false && Boolean(user.fixed_ip));

/** Fixed IP addresses. The controller keeps them on its list of known clients. */
export const reservations: Collection = {
  path: "rest/user",
  includes: isReservation,
  one: "reservation",
  key: "reservations",
  row: (user) => ({
    name: firstText(user, "name", "hostname", "mac"),
    ip: user.fixed_ip ?? null,
    mac: user.mac ?? null,
  }),
  matches: [
    (user, ref) => isSameMac(textOf(user, "mac"), ref),
    (user, ref) =>
      isSameText(textOf(user, "name"), ref) ||
      isSameText(textOf(user, "hostname"), ref) ||
      user.fixed_ip === ref,
    (user, ref) =>
      isPartOf(ref, textOf(user, "name")) ||
      isPartOf(ref, textOf(user, "hostname")),
  ],
};

const byVlanAndAddress = (
  a: { vlan: unknown; ip: string },
  b: { vlan: unknown; ip: string },
) =>
  byNumber("vlan")(a, b) || (ipToNumber(a.ip) ?? 0) - (ipToNumber(b.ip) ?? 0);

/** Reservations by VLAN and address. They don't name their network, so their address decides. */
export async function listReservations(client: UnifiClient) {
  const [users, allNetworks] = await Promise.all([
    client.list(reservations.path),
    client.list(networks.path),
  ]);
  const rows = users.filter(isReservation).map((user) => {
    const ip = textOf(user, "fixed_ip");
    const network = allNetworks.find((each) =>
      isInSubnet(ip, textOf(each, "ip_subnet")),
    );
    return {
      ...reservations.row(user),
      ip,
      network: network?.name ?? null,
      vlan: network?.vlan ?? null,
    };
  });
  return { reservations: rows.sort(byVlanAndAddress) };
}
