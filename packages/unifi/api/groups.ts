import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

const canDisconnectHome = {
  mostIs: "ask",
  careful: "Can disconnect Home Connection",
  note: "Changes can take your network offline and cut off Agent Tools' Home Connection.",
} as const;

export const groups: readonly ApiGroup[] = [
  {
    name: "unifi/console",
    label: "The console",
    note: "Reads show sites and devices waiting to join your network.",
  },
  {
    name: "unifi/clients",
    label: "Connected devices and presence",
    note: "Reads can show who is home by which devices are connected, with their names and addresses.",
    careful: "Can cut a device off",
  },
  {
    name: "unifi/devices",
    label: "UniFi devices",
    ...canDisconnectHome,
  },
  {
    name: "unifi/networks",
    label: "Networks",
    ...canDisconnectHome,
  },
  {
    name: "unifi/wifi",
    label: "Wi-Fi",
    ...canDisconnectHome,
  },
  {
    name: "unifi/firewall",
    label: "Firewall access",
    ...canDisconnectHome,
    note: `Rules control traffic between devices and networks. ${canDisconnectHome.note}`,
  },
  {
    name: "unifi/acl",
    label: "Network access rules",
    ...canDisconnectHome,
    careful: "Changes network access",
    note: `Rules allow or block traffic between devices. ${canDisconnectHome.note}`,
  },
  { name: "unifi/dns", label: "Local DNS", careful: "Changes a live address" },
  {
    name: "unifi/hotspot",
    label: "Guest Wi-Fi",
    note: "Reads show guests, their devices and whether they can connect.",
  },
  {
    name: "unifi/guest-access",
    label: "Guest network access",
    careful: "Changes who gets in",
    mostIs: "ask",
    note: "Changes can revoke guest access and personal Wi-Fi passwords.",
  },
  { name: "unifi/switching", label: "Switching" },
  {
    name: "unifi/vpn",
    label: "VPN access",
    note: "Reads show remote access servers and tunnels between networks.",
  },
  {
    name: "unifi/traffic",
    label: "Traffic lists",
    ...canDisconnectHome,
    careful: "Changes protection",
  },
  {
    name: "unifi/radius",
    label: "RADIUS authentication",
    note: "Reads show the profiles used to authenticate network devices.",
  },
  { name: "unifi/dpi", label: "Traffic inspection" },
];

export const group: ApiConfig["group"] = ({ method, path }) => {
  if (
    path === "/v1/info" ||
    path === "/v1/sites" ||
    path === "/v1/countries" ||
    path.startsWith("/v1/pending-devices")
  )
    return "unifi/console";
  if (path.startsWith("/v1/dpi/")) return "unifi/dpi";
  if (/\/clients(\/|$)/.test(path)) return "unifi/clients";
  if (/\/(devices|device-tags)(\/|$)/.test(path)) return "unifi/devices";
  if (/\/(networks|wans)(\/|$)/.test(path)) return "unifi/networks";
  if (/\/wifi\//.test(path)) return "unifi/wifi";
  if (/\/firewall\//.test(path)) return "unifi/firewall";
  if (/\/acl-rules(\/|$)/.test(path)) return "unifi/acl";
  if (/\/dns\//.test(path)) return "unifi/dns";
  if (/\/hotspot\//.test(path))
    return method === "GET" ? "unifi/hotspot" : "unifi/guest-access";
  if (/\/switching\//.test(path)) return "unifi/switching";
  if (/\/vpn\//.test(path)) return "unifi/vpn";
  if (/\/traffic-matching-lists(\/|$)/.test(path)) return "unifi/traffic";
  if (/\/radius\//.test(path)) return "unifi/radius";
  throw new Error(`No UniFi group for ${path}.`);
};
