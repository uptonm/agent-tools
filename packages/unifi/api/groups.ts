import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

const canDisconnectHome = {
  mostIs: "ask",
  careful: "Can disconnect Home Connection",
  note: "Changes can take your network offline and cut off Agent Tools' Home Connection.",
} as const;

export const groups: readonly ApiGroup[] = [
  { name: "unifi/console", label: "The console" },
  {
    name: "unifi/clients",
    label: "Clients",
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
    label: "Firewall",
    ...canDisconnectHome,
  },
  { name: "unifi/acl", label: "ACL rules", ...canDisconnectHome },
  { name: "unifi/dns", label: "Local DNS", careful: "Changes a live address" },
  { name: "unifi/hotspot", label: "Guest Wi-Fi", careful: "Lets somebody in" },
  { name: "unifi/switching", label: "Switching" },
  { name: "unifi/vpn", label: "VPN" },
  {
    name: "unifi/traffic",
    label: "Traffic lists",
    ...canDisconnectHome,
  },
  { name: "unifi/radius", label: "RADIUS" },
  { name: "unifi/dpi", label: "Traffic inspection" },
];

export const group: ApiConfig["group"] = ({ path }) => {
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
  if (/\/hotspot\//.test(path)) return "unifi/hotspot";
  if (/\/switching\//.test(path)) return "unifi/switching";
  if (/\/vpn\//.test(path)) return "unifi/vpn";
  if (/\/traffic-matching-lists(\/|$)/.test(path)) return "unifi/traffic";
  if (/\/radius\//.test(path)) return "unifi/radius";
  throw new Error(`No UniFi group for ${path}.`);
};
