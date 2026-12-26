import { HIDE_ME } from "./hide-me";

/** Stands in for a UniFi controller, with both of its APIs. */
export const UNIFI_KEY = "fake-unifi-key-3Jq8Wc0Zt5";

type Data = Record<string, unknown>;

const AP_MAC = "78:8a:20:00:00:01";
const SWITCH_MAC = "78:8a:20:00:00:02";
const GATEWAY_MAC = "78:8a:20:00:00:03";
const PHONE_MAC = "aa:bb:cc:00:00:01";
const BLOCKED_MAC = "aa:bb:cc:00:00:02";

/** The machine at home, on a cable to port 2 of the switch, for tests that say so. */
export const OWN_MAC = "aa:bb:cc:00:00:06";
export const OWN_IP = "10.0.20.4";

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
      version: "8.0.1",
      upgradable: true,
      upgrade_to_firmware: "8.0.7",
      led_override: "off",
      uplink: {
        type: "wire",
        uplink_mac: SWITCH_MAC,
        uplink_remote_port: 4,
      },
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
      uplink: { type: "wire", uplink_mac: GATEWAY_MAC, uplink_remote_port: 1 },
      port_table: [
        { port_idx: 1, name: "To the gateway", up: true, is_uplink: true },
        {
          ...{ port_idx: 2, name: "Port 2", up: true, port_poe: true },
          ...{ poe_enable: true, poe_mode: "auto", poe_power: "5.50" },
        },
        { port_idx: 3, up: false, port_poe: true, poe_mode: "off" },
        {
          ...{ port_idx: 4, name: "Hall", up: true, port_poe: true },
          ...{ poe_mode: "auto", poe_power: "9.10", portconf_id: "pc1" },
        },
      ],
      port_overrides: [
        { port_idx: 2, name: "Port 2", port_security_enabled: true },
        { port_idx: 3, poe_mode: "off" },
      ],
    },
    {
      _id: "d3",
      mac: GATEWAY_MAC,
      name: "Console",
      type: "udm",
      ip: "10.0.0.1",
      state: 1,
      port_table: [{ port_idx: 1, name: "Port 1", up: true }],
    },
  ],
  "stat/sta": [
    {
      mac: PHONE_MAC,
      hostname: "phone",
      ip: "10.0.20.9",
      essid: "Home",
      network: "IoT",
      is_wired: false,
      ap_mac: AP_MAC,
      signal: -50,
    },
    { mac: "aa:bb:cc:00:00:03", name: "Tablet", ip: "10.0.20.10" },
    { mac: "aa:bb:cc:00:00:04", name: "Tablet", ip: "10.0.20.11" },
    {
      mac: OWN_MAC,
      hostname: "nas",
      ip: OWN_IP,
      network: "IoT",
      is_wired: true,
      sw_mac: SWITCH_MAC,
      sw_port: 2,
    },
  ],
  "stat/alluser": [
    { mac: "aa:bb:cc:00:00:05", name: "Printer" },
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
  ...Object.fromEntries(
    [PHONE_MAC, "aa:bb:cc:00:00:02", "aa:bb:cc:00:00:05"].map((mac) => [
      `stat/stadpi/${encodeURIComponent(mac)}`,
      [{ by_app: [{ app: 5, rx_bytes: 7 }] }],
    ]),
  ),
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
    { _id: "w2", name: "Cafe", security: "open", enabled: false },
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
      mac: OWN_MAC,
      fixed_ip: OWN_IP,
    },
    { _id: "u3", name: "Visitor", mac: "aa:bb:cc:00:00:07" },
    // Somebody turned its fixed address off.
    {
      _id: "u4",
      hostname: "phone",
      mac: PHONE_MAC,
      use_fixedip: false,
      fixed_ip: "10.0.20.77",
    },
  ],
  "rest/portforward": [
    {
      _id: "p1",
      name: "Game server",
      enabled: true,
      proto: "tcp",
      pfwd_interface: "wan",
      dst_port: "25565",
      fwd: OWN_IP,
    },
    { _id: "p2", name: "Game voice", enabled: false },
    {
      _id: "p3",
      name: "Print",
      enabled: true,
      pfwd_interface: "wan",
      src: "any",
      proto: "tcp_udp",
      dst_port: "631",
      fwd: "10.0.20.30",
      fwd_port: "631",
      log: true,
    },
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
  "rest/portconf": [
    { _id: "pc1", name: "All", poe_mode: "auto" },
    { _id: "pc2", name: "Cameras", poe_mode: "auto" },
  ],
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

const WIFI = {
  id: "wifi-home",
  name: "Home",
  type: "STANDARD",
  enabled: true,
  hideName: false,
  network: { type: "SPECIFIC", networkId: "net-iot" },
  securityConfiguration: { type: "WPA2_PERSONAL", passphrase: HIDE_ME },
  metadata: { origin: "USER_DEFINED" },
};
const OPEN_WIFI = {
  ...{ ...WIFI, id: "wifi-cafe", name: "Cafe", enabled: false },
  securityConfiguration: { type: "OPEN" },
};

const userDefined = { metadata: { origin: "USER_DEFINED" } };
const between = (
  source: string,
  destination: string,
  filters: { source?: Data; destination?: Data } = {},
) => ({
  source: { zoneId: source, trafficFilter: filters.source },
  destination: { zoneId: destination, trafficFilter: filters.destination },
});
const newOnly = { connectionStateFilter: ["NEW", "INVALID"] };
const IPV4 = { ipProtocolScope: { ipVersion: "IPV4" } };

/** The network IoT is in the zone Devices, with the machine at home. */
const POLICIES: Data[] = [
  {
    ...{ id: "fp-dns", name: "Devices to DNS", enabled: true, index: 10000 },
    ...between("zone-devices", "zone-gateway", {
      destination: {
        type: "PORT",
        portFilter: {
          type: "PORTS",
          matchOpposite: false,
          items: [{ type: "PORT_NUMBER", value: 53 }],
        },
      },
    }),
    ipProtocolScope: {
      ipVersion: "IPV4",
      protocolFilter: { type: "PRESET", preset: { name: "TCP_UDP" } },
    },
    action: { type: "ALLOW", allowReturnTraffic: true },
    loggingEnabled: false,
    ...userDefined,
  },
  {
    ...{ id: "fp-tv", name: "No internet for the TV", enabled: false },
    ...between("zone-devices", "zone-external", {
      source: {
        type: "IP_ADDRESS",
        ipAddressFilter: {
          type: "IP_ADDRESSES",
          matchOpposite: false,
          items: [
            { type: "IP_ADDRESS", value: "10.0.20.40" },
            {
              type: "IP_ADDRESS_RANGE",
              start: "10.0.20.50",
              stop: "10.0.20.59",
            },
          ],
        },
      },
    }),
    ...IPV4,
    index: 10001,
    action: { type: "BLOCK" },
    loggingEnabled: false,
    ...userDefined,
  },
  {
    ...{ id: "fp-all", name: "No internet for devices", enabled: false },
    ...between("zone-devices", "zone-external"),
    ...IPV4,
    index: 10002,
    action: { type: "BLOCK" },
    loggingEnabled: false,
    ...userDefined,
  },
  {
    ...{ id: "fp-in", name: "Internal can't start", enabled: false },
    ...between("zone-internal", "zone-devices"),
    ...{ ...IPV4, ...newOnly },
    index: 10003,
    action: { type: "BLOCK" },
    loggingEnabled: false,
    ...userDefined,
  },
  // Older than the zones, so it has no ID.
  {
    ...{ name: "Old rule", enabled: true, index: 10004 },
    ...between("zone-internal", "zone-external"),
    ...IPV4,
    action: { type: "REJECT" },
  },
  {
    ...{ id: "fp-system", name: "Allow Return Traffic", enabled: true },
    ...between("zone-external", "zone-internal"),
    ...IPV4,
    index: 20000,
    action: { type: "ALLOW", allowReturnTraffic: false },
    connectionStateFilter: ["ESTABLISHED", "RELATED"],
    metadata: { origin: "SYSTEM_DEFINED" },
  },
];

const zone = (name: string, ...networkIds: string[]) => ({
  id: `zone-${name.toLowerCase()}`,
  name,
  networkIds,
});
const officialDevice = (
  id: string,
  macAddress: string,
  name: string,
  ipAddress: string,
) => ({
  id,
  macAddress,
  name,
  ipAddress,
  model: "Test Model",
  firmwareUpdatable: false,
  supported: true,
  state: "ONLINE",
});
const officialDevices = [
  officialDevice("dev-ap", AP_MAC.toUpperCase(), "Hall AP", "10.0.20.2"),
  officialDevice("dev-switch", SWITCH_MAC, "Rack Switch", "10.0.20.3"),
  officialDevice("dev-gateway", GATEWAY_MAC, "Console", "10.0.20.1"),
];
const uplinks: Record<string, string> = {
  "dev-ap": "dev-switch",
  "dev-switch": "dev-gateway",
};
const officialClient = (id: string, macAddress: string, ipAddress: string) => ({
  id,
  name: id,
  type: "WIRELESS",
  macAddress,
  ipAddress,
  uplinkDeviceId: "dev-ap",
  access: { type: "DEFAULT" },
});
const officialNetwork = (
  id: string,
  name: string,
  vlanId: number,
  hostIpAddress: string,
) => ({
  id,
  name,
  vlanId,
  default: vlanId === 1,
  enabled: true,
  management: "GATEWAY",
  metadata: { origin: "USER_DEFINED" },
  details: {
    ipv4Configuration: {
      hostIpAddress,
      prefixLength: 24,
      autoScaleEnabled: false,
    },
    cellularBackupEnabled: false,
    internetAccessEnabled: true,
    isolationEnabled: false,
    mdnsForwardingEnabled: false,
  },
});
const officialNetworks = [
  officialNetwork("net-default", "Default", 1, "10.0.1.1"),
  officialNetwork("net-iot", "IoT", 20, "10.0.20.1"),
];
const OFFICIAL_LISTS: Record<string, Data[]> = {
  devices: officialDevices.map((device) => ({
    ...device,
    features: [],
    interfaces: [],
  })),
  clients: [
    // More than one page, with the one that counts at the end.
    ...Array.from({ length: 120 }, (_, n) =>
      officialClient(
        `other-${n}`,
        `aa:bb:cc:01:00:${n.toString(16).padStart(2, "0")}`,
        `10.0.1.${n + 2}`,
      ),
    ),
    officialClient(
      "client-phone",
      PHONE_MAC.replaceAll(":", "").toUpperCase(),
      OWN_IP,
    ),
  ],
  "wifi/broadcasts": [WIFI, OPEN_WIFI],
  "dns/policies": [
    {
      ...{ id: "dns-nas", type: "A_RECORD", domain: "nas.home.arpa" },
      ...{ enabled: true, ipv4Address: "10.0.20.4", ttlSeconds: 300 },
    },
    {
      ...{ id: "dns-own", type: "FORWARD_DOMAIN", domain: "example.com" },
      ...{ enabled: true, ipAddress: "10.0.20.4" },
    },
  ],
  networks: officialNetworks.map(({ details, ...network }) => network),
  "firewall/zones": [
    zone("Internal", "net-default"),
    zone("Devices", "net-iot"),
    zone("External"),
    zone("Gateway"),
  ],
  "firewall/policies": POLICIES,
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

export const listsOf = (path: string) => LISTS[path] ?? [];
const GUESTS = ["aa:bb:cc:00:00:08", "aa:bb:cc:00:00:09"];

/** The same home a minute later. Only what moves by itself is different. */
export const aMinuteLater = ({ phoneLeft = false } = {}) => ({
  "stat/device": listsOf("stat/device").map(({ port_table, ...device }) => ({
    ...{ ...device, num_sta: 9, uptime: 660 },
    // Connected becomes provisioning. Offline stays offline.
    state: device.state === 1 ? 5 : device.state,
    ...(Array.isArray(port_table) && {
      port_table: port_table.map((port: Data) => ({
        ...{ ...port, up: port.up !== true },
        ...(port.poe_power !== undefined && { poe_power: "7.77" }),
      })),
    }),
  })),
  "stat/sta": [
    ...listsOf("stat/sta")
      .filter(({ mac }) => !(phoneLeft && mac === PHONE_MAC))
      .map((client) =>
        client.mac === PHONE_MAC
          ? { ...client, ip: "10.0.0.77", network: "Default", signal: -80 }
          : client,
      ),
    ...GUESTS.map((mac) => ({ mac, essid: "Home", is_wired: false })),
  ],
  "stat/alluser": listsOf("stat/alluser").map((client) => ({
    ...client,
    last_seen: 1_800_000_000,
  })),
});

/** `server` is where it listens, and its certificate if it has one. */
export function startFakeUnifi(
  server: { hostname?: string; port?: number; tls?: Bun.TLSOptions } = {},
) {
  const vouchers: Data[] = [{ id: "v1", code: "1234512345", name: "Party" }];
  /** Every request that would have changed something, in order. Nothing really changes. */
  const changes: Change[] = [];
  const usual = {
    /** Some keys only work on the official API. */
    refuseCommands: false,
    refuseQuietly: false,
    /** The key of an account that may only look. */
    isReadOnly: false,
    /** Some versions may not send a password in full. */
    hidePasswords: false,
    /** In place of what's usually there. */
    lists: {} as Record<string, Data[]>,
    officialAnswer: undefined as
      | ((path: string) => Response | undefined)
      | undefined,
  };
  const controls = { ...usual };

  function official(path: string, query: URLSearchParams, change: Change) {
    if (path === "info") return json({ applicationVersion: "10.4.57" });
    if (path === "sites") {
      const site = { id: OFFICIAL_SITE, name: "Default" };
      return json({ data: [{ ...site, internalReference: "default" }] });
    }
    const within = path.split(`sites/${OFFICIAL_SITE}/`)[1];
    if (within === undefined) return json({ statusCode: 404 }, 404);
    const overridden =
      change.method === "GET" && controls.officialAnswer?.(within);
    if (overridden) return overridden;

    const items =
      within === "hotspot/vouchers" ? vouchers : OFFICIAL_LISTS[within];
    if (change.method === "GET" && items) {
      const offset = Number(query.get("offset"));
      const limit = Number(query.get("limit") ?? 25);
      const data = items.slice(offset, offset + limit);
      return json({
        data,
        offset,
        limit,
        count: data.length,
        totalCount: items.length,
      });
    }
    if (/^devices\/dev-\w+\/statistics\/latest$/.test(within)) {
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
    const [, list = "", id = ""] = within.match(/^(.+)\/([^/]+)$/) ?? [];
    const one = OFFICIAL_LISTS[list]?.find((each) => each.id === id);
    if (one && change.method !== "POST") {
      if (change.method === "GET") {
        if (list === "devices") {
          const details = officialDevices.find((device) => device.id === id);
          return json({
            ...details,
            configurationId: "config",
            features: {},
            interfaces: {},
            ...(uplinks[id] && { uplink: { deviceId: uplinks[id] } }),
          });
        }
        if (list === "networks") {
          const found = officialNetworks.find((network) => network.id === id);
          if (found) {
            const { details, ...network } = found;
            return json({ ...network, ...details });
          }
        }
        return json(
          controls.hidePasswords
            ? JSON.parse(JSON.stringify(one).replaceAll(HIDE_ME, "********"))
            : one,
        );
      }
      changes.push(change);
      return change.method === "PUT"
        ? json({ ...one, ...(change.body as Data) })
        : new Response(null, { status: 200 });
    }
    if (change.method !== "POST") return json({ statusCode: 404 }, 404);
    changes.push(change);
    if (OFFICIAL_LISTS[within]) {
      const { metadata } = userDefined;
      return json({ id: "new-0", metadata, ...(change.body as Data) }, 201);
    }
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
    if (change.method !== "GET") {
      if (controls.refuseCommands) return refused("api.err.NoPermission", 403);
      // The real one can refuse with status 200.
      if (controls.refuseQuietly) return refused("api.err.InvalidPort", 200);
      changes.push(change);
      return json({ meta: { rc: "ok" }, data: [] });
    }
    const data = controls.lists[within] ?? LISTS[within];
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
      // The log is read with a POST.
      const isLook = change.method === "GET" || pathname.includes("/v2/");
      if (controls.isReadOnly && !isLook) return json({ statusCode: 403 }, 403);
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
      Object.assign(controls, usual);
    },
    stop: () => listener.stop(true),
  };
}
