import type { UnifiClient } from "../../client";
import { textOf } from "../../record";
import { byIdOrName, byText, type Collection } from "./collection";
import { networks } from "./network";

export const wlans: Collection = {
  path: "rest/wlanconf",
  one: "Wi-Fi network",
  key: "wlans",
  row: (wlan) => ({
    name: textOf(wlan, "name"),
    security: [wlan.security, wlan.wpa_mode].filter(Boolean).join("/") || null,
    band: wlan.wlan_band ?? null,
    guest: Boolean(wlan.is_guest),
    enabled: wlan.enabled ?? null,
  }),
  matches: byIdOrName,
};

/** Wi-Fi networks, each with the network and VLAN its devices end up on. */
export async function listWlans(client: UnifiClient) {
  const [all, allNetworks] = await Promise.all([
    client.list(wlans.path),
    client.list(networks.path),
  ]);
  const rows = all.map((wlan) => {
    const network = allNetworks.find(
      ({ _id }) => _id !== undefined && _id === wlan.networkconf_id,
    );
    return {
      ...wlans.row(wlan),
      network: network?.name ?? null,
      vlan: network?.vlan ?? null,
    };
  });
  return { wlans: rows.sort(byText("name")) };
}
