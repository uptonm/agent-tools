import type { ToolCase } from "./tool-case";

const AP = { name: "Hall AP", mac: "78:8a:20:00:00:01" };
const PHONE = "aa:bb:cc:00:00:01";
const COMMAND = "/proxy/network/api/s/default/cmd";
const OFFICIAL = "/proxy/network/integration/v1/sites/9a1b";

const reads: ToolCase[] = [
  {
    tool: "unifi_get_health",
    output: {
      wifiScore: 97,
      averageWifiUtilizationPercent: 12.3,
      devicesConnected: 2,
      devicesDisconnected: 1,
      connectedByType: { uap: "1/2", usw: "1/1" },
    },
  },
  {
    tool: "unifi_get_site_health",
    output: { subsystems: [{ subsystem: "wan", status: "ok" }] },
  },
  { tool: "unifi_get_site", output: { name: "default", desc: "My home" } },
  {
    tool: "unifi_get_controller",
    output: { host: "Console", version: "10.4.57", uptimeDays: 1.5 },
  },
  {
    tool: "unifi_list_events",
    input: { limit: 1 },
    output: {
      events: [
        {
          time: "1970-01-01T00:00:02.000Z",
          key: "ROAMED",
          title: "Client Roamed",
        },
      ],
    },
  },
  {
    tool: "unifi_list_alarms",
    output: { alarms: [{ key: "AP_LOST", title: "AP Lost" }] },
  },
  {
    tool: "unifi_list_devices",
    output: {
      devices: [
        { ...AP, connected: true, clients: 4 },
        { name: "Rack Switch", type: "usw", connected: false },
      ],
    },
  },
  // Without colons, as home promised.
  {
    tool: "unifi_get_device",
    input: { name: "788A20000001" },
    output: { ...AP, _id: "d1", x_authkey: "[hidden]" },
  },
  {
    tool: "unifi_get_device_stats",
    input: { device: "hall ap" },
    output: { device: "Hall AP", stats: { cpuUtilizationPct: 3 } },
  },
  {
    tool: "unifi_list_rogue_aps",
    output: { rogueAps: [{ name: "Neighbor", bssid: "00:00:00:00:00:09" }] },
  },
  {
    tool: "unifi_list_clients",
    output: {
      clients: [
        { name: "phone", mac: PHONE, wifi: "Home" },
        { name: "Tablet" },
        { name: "Tablet" },
      ],
    },
  },
  {
    tool: "unifi_list_known_clients",
    output: {
      clients: [
        { name: "Old Laptop", blocked: true, lastSeen: null },
        { name: "phone", blocked: false, lastSeen: "2023-11-14T22:13:20.000Z" },
      ],
    },
  },
  {
    tool: "unifi_get_client",
    input: { name: "10.0.20.9" },
    output: { mac: PHONE, signal: -50 },
  },
  { tool: "unifi_list_guests", output: { guests: [{ mac: PHONE }] } },
  {
    tool: "unifi_list_vouchers",
    output: { vouchers: [{ id: "v1", code: "1234512345" }] },
  },
  {
    tool: "unifi_get_voucher",
    input: { id: "v1" },
    output: { id: "v1", name: "Party" },
  },
  {
    tool: "unifi_list_networks",
    output: {
      networks: [
        { name: "Default", dhcp: "off" },
        { name: "IoT", vlan: 20, dhcp: "10.0.20.100-10.0.20.200" },
        { name: "Lab 2020" },
        { name: "WAN", dhcp: null },
        { name: "Away" },
      ],
    },
  },
  {
    tool: "unifi_get_network",
    input: { name: "20" },
    output: { _id: "n2", name: "IoT" },
  },
  {
    tool: "unifi_list_wlans",
    output: {
      wlans: [
        { name: "Home", security: "wpapsk/wpa2", network: "IoT", vlan: 20 },
      ],
    },
  },
  {
    tool: "unifi_get_wlan",
    input: { name: "home" },
    output: {
      x_passphrase: "[hidden]",
      private_preshared_keys_enabled: true,
      private_preshared_keys: "[hidden]",
      sae_psk: "[hidden]",
    },
  },
  {
    tool: "unifi_list_reservations",
    output: {
      reservations: [
        { name: "nas", ip: "10.0.20.4", network: "IoT", vlan: 20 },
        { name: "Printer", ip: "10.0.20.30", network: "IoT", vlan: 20 },
      ],
    },
  },
  {
    tool: "unifi_get_reservation",
    input: { name: "10.0.20.4" },
    output: { hostname: "nas" },
  },
  {
    tool: "unifi_list_port_forwards",
    output: {
      portForwards: [
        { name: "Game server", forwardTo: "10.0.20.4:25565" },
        { name: "Game voice", enabled: false, forwardTo: null },
      ],
    },
  },
  {
    tool: "unifi_get_port_forward",
    input: { name: "server" },
    output: { _id: "p1" },
  },
  {
    tool: "unifi_list_firewall_rules",
    output: { firewallRules: [{ id: "f1", index: 2000 }, { id: "f2" }] },
  },
  {
    tool: "unifi_get_firewall_rule",
    input: { name: "f2" },
    output: { name: "Allow DNS" },
  },
  {
    tool: "unifi_list_firewall_groups",
    output: { firewallGroups: [{ name: "Private", members: ["10.0.0.0/8"] }] },
  },
  {
    tool: "unifi_get_firewall_group",
    input: { name: "Private" },
    output: { _id: "g1" },
  },
  {
    tool: "unifi_list_port_profiles",
    output: { portProfiles: [{ name: "All", poe: "auto" }] },
  },
  {
    tool: "unifi_get_port_profile",
    input: { name: "All" },
    output: { _id: "pc1" },
  },
  {
    tool: "unifi_list_wlan_groups",
    output: { wlanGroups: [{ name: "Default" }] },
  },
  {
    tool: "unifi_get_wlan_group",
    input: { name: "Default" },
    output: { _id: "wg1" },
  },
  {
    tool: "unifi_list_user_groups",
    output: {
      userGroups: [{ name: "Slow", down: "5000 Kbps", up: "unlimited" }],
    },
  },
  {
    tool: "unifi_get_user_group",
    input: { name: "Slow" },
    output: { qos_rate_max_down: 5000 },
  },
  {
    tool: "unifi_list_radius_profiles",
    output: { radiusProfiles: [{ name: "Office" }] },
  },
  {
    tool: "unifi_get_radius_profile",
    input: { name: "Office" },
    output: { auth_servers: [{ ip: "10.0.0.9", x_secret: "[hidden]" }] },
  },
  {
    tool: "unifi_list_radius_accounts",
    output: { radiusAccounts: [{ name: "ada" }] },
  },
  {
    tool: "unifi_get_radius_account",
    input: { name: "ada" },
    output: { vlan: 20, x_password: "[hidden]" },
  },
  { tool: "unifi_list_routes", output: { routes: [{ name: "To lab" }] } },
  {
    tool: "unifi_get_route",
    input: { name: "To lab" },
    output: { type: "static-route" },
  },
  {
    tool: "unifi_list_dynamic_dns",
    output: {
      dynamicDns: [{ service: "dyndns", hostname: "home.example.com" }],
    },
  },
  {
    tool: "unifi_list_settings",
    output: { settings: [{ key: "mgmt" }, { key: "snmp" }] },
  },
  {
    tool: "unifi_get_settings",
    input: { name: "SNMP" },
    output: { key: "snmp", enabled: true, community: "[hidden]" },
  },
  {
    tool: "unifi_list_dpi_apps",
    output: { dpiApps: [{ name: "Block video" }] },
  },
  {
    tool: "unifi_get_dpi_app",
    input: { name: "video" },
    output: { _id: "da1" },
  },
  { tool: "unifi_list_dpi_groups", output: { dpiGroups: [{ name: "Kids" }] } },
  {
    tool: "unifi_get_dpi_group",
    input: { name: "Kids" },
    output: { _id: "dg1" },
  },
  {
    tool: "unifi_get_site_dpi",
    output: { stats: [{ by_app: [{ app: 1, rx_bytes: 10 }] }] },
  },
  {
    tool: "unifi_get_client_dpi",
    input: { client: "phone" },
    output: { mac: PHONE, stats: [{ by_app: [{ app: 5 }] }] },
  },
];

const changes: ToolCase[] = [
  {
    tool: "unifi_restart_device",
    input: { device: "Hall AP" },
    output: { device: "Hall AP", restarting: true },
    change: {
      path: `${OFFICIAL}/devices/dev-ap/actions`,
      body: { action: "RESTART" },
    },
  },
  {
    tool: "unifi_power_cycle_port",
    input: { device: "Rack Switch", port: 4 },
    output: { device: "Rack Switch", port: 4 },
    change: {
      path: `${COMMAND}/devmgr`,
      body: { cmd: "power-cycle", mac: "78:8a:20:00:00:02", port_idx: 4 },
    },
  },
  {
    tool: "unifi_block_client",
    input: { client: "phone" },
    output: { mac: PHONE, blocked: true },
    change: {
      path: `${COMMAND}/stamgr`,
      body: { cmd: "block-sta", mac: PHONE },
    },
  },
  {
    tool: "unifi_unblock_client",
    input: { client: "Old Laptop" },
    output: { client: "Old Laptop", blocked: false },
    change: {
      path: `${COMMAND}/stamgr`,
      body: { cmd: "unblock-sta", mac: "aa:bb:cc:00:00:02" },
    },
  },
  {
    tool: "unifi_reconnect_client",
    input: { client: PHONE },
    output: { client: "phone", disconnected: true },
    change: {
      path: `${COMMAND}/stamgr`,
      body: { cmd: "kick-sta", mac: PHONE },
    },
  },
  {
    tool: "unifi_authorize_guest",
    input: { client: "10.0.20.9", minutes: 60 },
    output: { client: "phone", authorized: true, minutes: 60 },
    change: {
      path: `${OFFICIAL}/clients/client-phone/actions`,
      body: { action: "AUTHORIZE_GUEST_ACCESS", timeLimitMinutes: 60 },
    },
  },
  {
    tool: "unifi_create_vouchers",
    input: { count: 2, minutes: 30, name: "Day pass", guests: 1 },
    output: { vouchers: [{ code: "999990" }, { code: "999991" }] },
    change: {
      path: `${OFFICIAL}/hotspot/vouchers`,
      body: {
        count: 2,
        name: "Day pass",
        timeLimitMinutes: 30,
        authorizedGuestLimit: 1,
      },
    },
  },
  {
    tool: "unifi_delete_voucher",
    input: { id: "v1" },
    output: { id: "v1", deleted: true },
    change: { method: "DELETE", path: `${OFFICIAL}/hotspot/vouchers/v1` },
  },
];

/** One for each UniFi tool. */
export const unifiCases = [...reads, ...changes];
