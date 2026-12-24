import { HIDE_ME } from "./hide-me";

/** Stands in for a UniFi controller, with both of its APIs. */
export const UNIFI_KEY = "fake-unifi-key-3Jq8Wc0Zt5";

type Data = Record<string, unknown>;

const AP_MAC = "78:8a:20:00:00:01";
const SWITCH_MAC = "78:8a:20:00:00:02";
const PHONE_MAC = "aa:bb:cc:00:00:01";
const BLOCKED_MAC = "aa:bb:cc:00:00:02";

/** What `api/s/default/<path>` lists. */
const LISTS: Record<string, Data[]> = {
  "stat/device": [
    {
      _id: "d1",
      mac: AP_MAC,
      name: "Hall AP",
      type: "uap",
      model: "U7PRO",
      ip: "10.0.0.2",
      state: 1,
      upgradable: false,
      uptime: 600,
      num_sta: 4,
      x_authkey: HIDE_ME,
      syslog_key: HIDE_ME,
    },
    {
      _id: "d2",
      mac: SWITCH_MAC,
      name: "Rack Switch",
      type: "usw",
      state: 0,
      port_table: [{ port_idx: 4, poe_enable: true }],
    },
  ],
  "stat/sta": [
    {
      mac: PHONE_MAC,
      hostname: "phone",
      ip: "10.0.20.9",
      essid: "Home",
      is_wired: false,
      signal: -50,
    },
    { mac: "aa:bb:cc:00:00:03", name: "Tablet", ip: "10.0.20.10" },
    { mac: "aa:bb:cc:00:00:04", name: "Tablet", ip: "10.0.20.11" },
  ],
  "stat/alluser": [
    { mac: PHONE_MAC, hostname: "phone", last_seen: 1_700_000_000 },
    { mac: BLOCKED_MAC, name: "Old Laptop", blocked: true },
  ],
  "stat/health": [{ subsystem: "wan", status: "ok" }],
  "stat/sysinfo": [
    {
      name: "Console",
      ubnt_device_type: "UDMPRO",
      version: "10.4.57",
      update_available: false,
      uptime: 129_600,
      x_api_token: HIDE_ME,
    },
  ],
  "stat/widget/health": [
    {
      wifi_score: { client_score_avg: 97, clients: 3 },
      average_wifi_utilization: { total: 12.34 },
      devices_status: {
        uap: { adopted: 2, connected: 1, disconnected: 1 },
        usw: { adopted: 1, connected: 1, disconnected: 0 },
        ugw: { adopted: 0 },
      },
    },
  ],
  "stat/rogueap": [{ essid: "Neighbor", bssid: "00:00:00:00:00:09" }],
  "stat/authorization": [{ mac: PHONE_MAC, authorized_by: "voucher" }],
  "stat/sitedpi": [{ by_app: [{ app: 1, rx_bytes: 10 }] }],
  [`stat/stadpi/${encodeURIComponent(PHONE_MAC)}`]: [
    { by_app: [{ app: 5, rx_bytes: 7 }] },
  ],
  "rest/networkconf": [
    { _id: "n3", name: "WAN", purpose: "wan", x_wan_password: HIDE_ME },
    {
      _id: "n2",
      name: "IoT",
      purpose: "corporate",
      vlan: 20,
      ip_subnet: "10.0.20.1/24",
      dhcpd_enabled: true,
      dhcpd_start: "10.0.20.100",
      dhcpd_stop: "10.0.20.200",
    },
    {
      _id: "n1",
      name: "Default",
      purpose: "corporate",
      ip_subnet: "10.0.0.1/24",
    },
    // Its name has another network's VLAN in it.
    { _id: "n4", name: "Lab 2020", purpose: "guest", vlan: 30 },
    {
      _id: "n5",
      name: "Away",
      purpose: "vpn-client",
      wireguard_client_configuration_file: HIDE_ME,
      notes: `[Interface]\nPrivateKey = ${HIDE_ME}`,
      openvpn_text: `-----BEGIN OpenVPN Static key V1-----\n${HIDE_ME}`,
    },
  ],
  "rest/wlanconf": [
    {
      _id: "w1",
      name: "Home",
      security: "wpapsk",
      wpa_mode: "wpa2",
      enabled: true,
      networkconf_id: "n2",
      x_passphrase: HIDE_ME,
      x_iapp_key: HIDE_ME,
      private_preshared_keys_enabled: true,
      private_preshared_keys: [{ password: HIDE_ME, networkconf_id: "n2" }],
      sae_psk: [{ psk: HIDE_ME }],
    },
  ],
  "rest/user": [
    {
      _id: "u1",
      name: "Printer",
      mac: "aa:bb:cc:00:00:05",
      use_fixedip: true,
      fixed_ip: "10.0.20.30",
    },
    {
      _id: "u2",
      hostname: "nas",
      mac: "aa:bb:cc:00:00:06",
      fixed_ip: "10.0.20.4",
    },
    { _id: "u3", name: "Visitor", mac: "aa:bb:cc:00:00:07" },
  ],
  "rest/portforward": [
    {
      _id: "p1",
      name: "Game server",
      enabled: true,
      proto: "tcp",
      pfwd_interface: "wan",
      dst_port: "25565",
      fwd: "10.0.20.4",
    },
    { _id: "p2", name: "Game voice", enabled: false },
  ],
  "rest/firewallrule": [
    { _id: "f2", name: "Allow DNS", ruleset: "LAN_IN", rule_index: 2001 },
    {
      _id: "f1",
      name: "Drop IoT",
      ruleset: "LAN_IN",
      rule_index: 2000,
      action: "drop",
    },
  ],
  "rest/firewallgroup": [
    {
      _id: "g1",
      name: "Private",
      group_type: "address-group",
      group_members: ["10.0.0.0/8"],
    },
  ],
  "rest/portconf": [{ _id: "pc1", name: "All", poe_mode: "auto" }],
  "rest/wlangroup": [{ _id: "wg1", name: "Default" }],
  "rest/usergroup": [
    {
      _id: "ug1",
      name: "Slow",
      qos_rate_max_down: 5000,
      qos_rate_max_up: -1,
    },
  ],
  "rest/radiusprofile": [
    {
      _id: "rp1",
      name: "Office",
      auth_servers: [{ ip: "10.0.0.9", port: 1812, x_secret: HIDE_ME }],
    },
  ],
  "rest/account": [{ _id: "ra1", name: "ada", x_password: HIDE_ME, vlan: 20 }],
  "rest/routing": [{ _id: "r1", name: "To lab", type: "static-route" }],
  "rest/dpiapp": [{ _id: "da1", name: "Block video" }],
  "rest/dpigroup": [{ _id: "dg1", name: "Kids" }],
  "rest/dynamicdns": [
    { service: "dyndns", hostname: "home.example.com", x_password: HIDE_ME },
  ],
  "rest/setting": [
    { key: "mgmt", x_ssh_password: HIDE_ME, led_enabled: true },
    { key: "snmp", community: HIDE_ME, enabled: true },
  ],
};

const OFFICIAL_SITE = "9a1b";
const OFFICIAL_LISTS: Record<string, Data[]> = {
  devices: [
    { id: "dev-ap", macAddress: AP_MAC.toUpperCase(), name: "Hall AP" },
    { id: "dev-switch", macAddress: SWITCH_MAC, name: "Rack Switch" },
  ],
  clients: [
    // More than one page, with the one that counts at the end.
    ...Array.from({ length: 120 }, (_, n) => ({ id: `other-${n}` })),
    { id: "client-phone", macAddress: PHONE_MAC },
  ],
};

const json = (body: unknown, status = 200) => Response.json(body, { status });
const refused = (msg: string, status = 400) =>
  json({ meta: { rc: "error", msg }, data: [] }, status);

const CONSOLE = { name: "Console", hardware: { shortname: "UDMPRO" } };

interface Change {
  method: string;
  path: string;
  body: unknown;
}

/** `server` is where it listens, and its certificate if it has one. */
export function startFakeUnifi(
  server: { hostname?: string; port?: number; tls?: Bun.TLSOptions } = {},
) {
  const vouchers: Data[] = [{ id: "v1", code: "1234512345", name: "Party" }];
  /** Every request that would have changed something, in order. Nothing really changes. */
  const changes: Change[] = [];
  const controls = {
    /** Some keys only work on the official API. */
    refuseCommands: false,
  };

  function official(path: string, query: URLSearchParams, change: Change) {
    if (path === "info") return json({ applicationVersion: "10.4.57" });
    if (path === "sites") {
      const site = { id: OFFICIAL_SITE, name: "Default" };
      return json({ data: [{ ...site, internalReference: "default" }] });
    }
    const within = path.split(`sites/${OFFICIAL_SITE}/`)[1];
    if (within === undefined) return json({ statusCode: 404 }, 404);

    const items =
      within === "hotspot/vouchers" ? vouchers : OFFICIAL_LISTS[within];
    if (change.method === "GET" && items) {
      const offset = Number(query.get("offset"));
      const data = items.slice(offset, offset + Number(query.get("limit")));
      return json({ data, totalCount: items.length });
    }
    if (within === "devices/dev-ap/statistics/latest") {
      return json({ uptimeSec: 600, cpuUtilizationPct: 3 });
    }
    const voucherId = within.split("hotspot/vouchers/")[1];
    if (voucherId) {
      const voucher = vouchers.find(({ id }) => id === voucherId);
      if (!voucher) return json({ statusCode: 404 }, 404);
      if (change.method === "GET") return json(voucher);
      changes.push(change);
      return json({ vouchersDeleted: 1 });
    }
    if (change.method !== "POST") return json({ statusCode: 404 }, 404);
    changes.push(change);
    if (within === "hotspot/vouchers") {
      const { count, ...rest } = change.body as { count: number };
      const made = Array.from({ length: count }, (_, n) => ({
        id: `new-${n}`,
        code: `99999${n}`,
        ...rest,
      }));
      return json({ vouchers: made }, 201);
    }
    // Actions answer with nothing at all.
    return new Response(null, { status: 200 });
  }

  function networkApp(path: string, change: Change) {
    if (path === "api/self/sites") {
      return json({
        meta: { rc: "ok" },
        data: [{ name: "default", desc: "My home", _id: "s1" }],
      });
    }
    if (path.startsWith("v2/api/site/default/system-log/")) {
      const isCritical = path.endsWith("/critical");
      return json({
        data: isCritical
          ? [{ key: "AP_LOST", title_raw: "AP Lost", timestamp: 1000 }]
          : [
              { key: "ROAMED", title_raw: "Client Roamed", timestamp: 2000 },
              { key: "AP_LOST", title_raw: "AP Lost", timestamp: 1000 },
            ],
      });
    }
    const within = path.split("api/s/default/")[1];
    if (within === undefined) return refused("api.err.NoSiteContext", 401);
    if (within.startsWith("cmd/")) {
      if (controls.refuseCommands) return refused("api.err.NoPermission", 403);
      const { port_idx } = change.body as { port_idx?: number };
      // The real one can refuse with status 200.
      if (port_idx === 99) return refused("api.err.InvalidPort", 200);
      changes.push(change);
      return json({ meta: { rc: "ok" }, data: [] });
    }
    const data = LISTS[within];
    return data
      ? json({ meta: { rc: "ok" }, data })
      : refused("api.err.NotFound", 404);
  }

  const listener = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    ...server,
    async fetch(request) {
      const { pathname, searchParams } = new URL(request.url);
      // The console tells anyone what it is, and has no other apps.
      if (pathname === "/api/system") return json(CONSOLE);
      if (!pathname.startsWith("/proxy/network/")) return json({}, 404);
      if (request.headers.get("x-api-key") !== UNIFI_KEY) {
        return refused("api.err.LoginRequired", 401);
      }
      const text = await request.text();
      const change = {
        method: request.method,
        path: pathname,
        body: text ? JSON.parse(text) : null,
      };
      const path = pathname.replace("/proxy/network/", "");
      const officialPath = path.split("integration/v1/")[1];
      return officialPath === undefined
        ? networkApp(path, change)
        : official(officialPath, searchParams, change);
    },
  });

  return {
    address: listener.url.origin,
    changes,
    controls,
    reset() {
      changes.length = 0;
      controls.refuseCommands = false;
    },
    stop: () => listener.stop(true),
  };
}
