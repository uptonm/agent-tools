import type { ToolCase } from "./tool-case";

const AP = { name: "Hall AP", mac: "78:8a:20:00:00:01" };
const PHONE = "aa:bb:cc:00:00:01";
const COMMAND = "/proxy/network/api/s/default/cmd";
const REST = "/proxy/network/api/s/default/rest";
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
        { name: "Console", type: "udm" },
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
    tool: "unifi_list_ports",
    input: { device: "Rack Switch" },
    output: {
      device: "Rack Switch",
      ports: [
        { port: 1, isUplink: true, power: null },
        { port: 2, name: "Port 2", power: "on", watts: 5.5, profile: null },
        { port: 3, name: "Port 3", isUp: false, power: "off" },
        { port: 4, profile: "All", connectedDevice: "Hall AP" },
      ],
    },
  },
  {
    tool: "unifi_list_dns_names",
    output: {
      names: [
        {
          id: "dns-nas",
          name: "nas.home.arpa",
          type: "A",
          leadsTo: "10.0.20.4",
        },
        { id: "dns-own", type: "FORWARD_DOMAIN" },
      ],
    },
  },
  {
    tool: "unifi_list_firewall_policies",
    output: {
      zones: [
        { name: "Internal", networks: [{ name: "Default" }] },
        {
          name: "Devices",
          networks: [{ name: "IoT", subnet: "10.0.20.1/24" }],
        },
        { name: "External", networks: [] },
        { name: "Gateway" },
      ],
      policies: [
        {
          id: "fp-dns",
          action: "allow",
          from: "anything in Devices",
          to: "anything in Gateway port 53",
          traffic: "TCP+UDP",
        },
        {
          id: "fp-tv",
          from: "10.0.20.40, 10.0.20.50-10.0.20.59 in Devices",
          enabled: false,
        },
        { id: "fp-all" },
        { id: "fp-in", newConnectionsOnly: true },
        { id: null, name: "Old rule", madeBy: null },
        { id: "fp-system", madeBy: "system defined" },
      ],
    },
  },
  {
    tool: "unifi_get_firewall_policy",
    input: { policy: "Devices to DNS" },
    output: { policy: { id: "fp-dns", index: 10000 } },
  },
  {
    tool: "unifi_list_rogue_aps",
    output: { rogueAps: [{ name: "Neighbor", bssid: "00:00:00:00:00:09" }] },
  },
  {
    tool: "unifi_list_clients",
    output: {
      clients: [
        { name: "nas", wired: true },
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
        { name: "Printer" },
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
        { name: "Cafe", security: "open", enabled: false },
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
        { name: "Print", forwardTo: "10.0.20.30:631" },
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
    output: {
      portProfiles: [{ name: "All", poe: "auto" }, { name: "Cameras" }],
    },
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

/** Port 2's own settings, which a change to another port has to leave alone. */
const PORT_2 = { port_idx: 2, name: "Port 2", port_security_enabled: true };

const settings: ToolCase[] = [
  {
    tool: "unifi_end_guest_access",
    input: { client: "phone" },
    output: { client: "phone", authorized: false },
    change: {
      path: `${OFFICIAL}/clients/client-phone/actions`,
      body: { action: "UNAUTHORIZE_GUEST_ACCESS" },
    },
  },
  {
    tool: "unifi_set_fixed_ip",
    input: { client: "phone", ip: "10.0.20.60" },
    output: { client: "phone", fixedIp: "10.0.20.60", network: "IoT" },
    change: {
      method: "PUT",
      path: `${REST}/user/u4`,
      body: { use_fixedip: true, fixed_ip: "10.0.20.60", network_id: "n2" },
    },
  },
  {
    tool: "unifi_remove_fixed_ip",
    input: { client: "Printer" },
    output: { client: "Printer", fixedIp: null, before: "10.0.20.30" },
    change: {
      method: "PUT",
      path: `${REST}/user/u1`,
      body: { use_fixedip: false },
    },
  },
  {
    tool: "unifi_rename_client",
    input: { client: "phone", name: "Ada's phone" },
    output: { client: "Ada's phone", before: "phone" },
    change: {
      method: "PUT",
      path: `${REST}/user/u4`,
      body: { name: "Ada's phone" },
    },
  },
  {
    tool: "unifi_switch_wlan",
    input: { wlan: "Cafe", state: "on" },
    output: { wifi: "Cafe", enabled: true },
    change: {
      method: "PUT",
      path: `${OFFICIAL}/wifi/broadcasts/wifi-cafe`,
      body: {
        name: "Cafe",
        type: "STANDARD",
        enabled: true,
        hideName: false,
        network: { type: "SPECIFIC", networkId: "net-iot" },
        securityConfiguration: { type: "OPEN" },
      },
    },
  },
  {
    tool: "unifi_change_wlan_password",
    input: { wlan: "Home", password: "New-Pass word=9" },
    output: { wifi: "Home", passwordChanged: true },
    change: {
      method: "PUT",
      path: `${OFFICIAL}/wifi/broadcasts/wifi-home`,
      body: {
        name: "Home",
        type: "STANDARD",
        enabled: true,
        hideName: false,
        network: { type: "SPECIFIC", networkId: "net-iot" },
        securityConfiguration: {
          type: "WPA2_PERSONAL",
          passphrase: "New-Pass word=9",
        },
      },
    },
  },
  {
    tool: "unifi_create_dns_name",
    input: { name: "Printer.home.arpa", leadsTo: "10.0.20.30" },
    output: {
      created: { id: "new-0", name: "printer.home.arpa", type: "A" },
    },
    change: {
      path: `${OFFICIAL}/dns/policies`,
      body: {
        type: "A_RECORD",
        enabled: true,
        domain: "printer.home.arpa",
        ipv4Address: "10.0.20.30",
        ttlSeconds: 14_400,
      },
    },
  },
  {
    tool: "unifi_delete_dns_name",
    input: { id: "dns-nas" },
    output: { deleted: { name: "nas.home.arpa" } },
    change: { method: "DELETE", path: `${OFFICIAL}/dns/policies/dns-nas` },
  },
  {
    tool: "unifi_set_port_profile",
    input: { device: "Rack Switch", port: 4, profile: "Cameras" },
    output: { port: 4, profile: "Cameras", before: "All" },
    change: {
      method: "PUT",
      path: `${REST}/device/d2`,
      body: {
        port_overrides: [
          PORT_2,
          { port_idx: 3, poe_mode: "off" },
          { port_idx: 4, portconf_id: "pc2" },
        ],
      },
    },
  },
  {
    tool: "unifi_set_port_power",
    input: { device: "Rack Switch", port: 4, power: "off" },
    output: { port: 4, power: "off", before: "on" },
    change: {
      method: "PUT",
      path: `${REST}/device/d2`,
      body: {
        port_overrides: [
          PORT_2,
          { port_idx: 3, poe_mode: "off" },
          { port_idx: 4, portconf_id: "pc1", poe_mode: "off" },
        ],
      },
    },
  },
  {
    tool: "unifi_update_device",
    input: { device: "Hall AP" },
    output: { device: "Hall AP", from: "8.0.1", to: "8.0.7" },
    change: {
      path: `${COMMAND}/devmgr`,
      body: { cmd: "upgrade", mac: AP.mac },
    },
  },
  {
    tool: "unifi_rename_device",
    input: { device: "Hall AP", name: "Stairs AP" },
    output: { device: "Stairs AP", before: "Hall AP" },
    change: {
      method: "PUT",
      path: `${REST}/device/d1`,
      body: { name: "Stairs AP" },
    },
  },
  {
    tool: "unifi_set_device_light",
    input: { device: "Hall AP", light: "default" },
    output: { light: "default", before: "off" },
    change: {
      method: "PUT",
      path: `${REST}/device/d1`,
      body: { led_override: "default" },
    },
  },
  {
    tool: "unifi_locate_device",
    input: { device: "Hall AP" },
    output: { device: "Hall AP", flashing: true },
    change: {
      path: `${COMMAND}/devmgr`,
      body: { cmd: "set-locate", mac: AP.mac },
    },
  },
  {
    tool: "unifi_create_firewall_policy",
    input: {
      name: "No mail from the camera",
      action: "block",
      fromZone: "Devices",
      toZone: "External",
      from: "10.0.20.70, 10.0.20.128/28",
      ports: "25,465-587",
    },
    output: {
      created: {
        id: "new-0",
        from: "10.0.20.70, 10.0.20.128/28 in Devices",
        to: "anything in External port 25, 465-587",
        newConnectionsOnly: true,
      },
    },
    change: {
      path: `${OFFICIAL}/firewall/policies`,
      body: {
        name: "No mail from the camera",
        enabled: true,
        action: { type: "BLOCK" },
        source: {
          zoneId: "zone-devices",
          trafficFilter: {
            type: "IP_ADDRESS",
            ipAddressFilter: {
              type: "IP_ADDRESSES",
              matchOpposite: false,
              items: [
                { type: "IP_ADDRESS", value: "10.0.20.70" },
                { type: "SUBNET", value: "10.0.20.128/28" },
              ],
            },
          },
        },
        destination: {
          zoneId: "zone-external",
          trafficFilter: {
            type: "PORT",
            portFilter: {
              type: "PORTS",
              matchOpposite: false,
              items: [
                { type: "PORT_NUMBER", value: 25 },
                { type: "PORT_NUMBER_RANGE", start: 465, stop: 587 },
              ],
            },
          },
        },
        ipProtocolScope: {
          ipVersion: "IPV4",
          protocolFilter: { type: "PRESET", preset: { name: "TCP_UDP" } },
        },
        connectionStateFilter: ["NEW", "INVALID"],
        loggingEnabled: false,
      },
    },
  },
  {
    tool: "unifi_switch_firewall_policy",
    input: { policy: "fp-tv", state: "on" },
    output: { policy: { name: "No internet for the TV", enabled: true } },
    change: {
      method: "PUT",
      path: `${OFFICIAL}/firewall/policies/fp-tv`,
      // The whole policy, without what UniFi itself keeps about it.
      body: {
        name: "No internet for the TV",
        enabled: true,
        source: {
          zoneId: "zone-devices",
          trafficFilter: {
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
        },
        destination: { zoneId: "zone-external" },
        ipProtocolScope: { ipVersion: "IPV4" },
        action: { type: "BLOCK" },
        loggingEnabled: false,
      },
    },
  },
  {
    tool: "unifi_delete_firewall_policy",
    input: { policy: "No internet for the TV" },
    output: { deleted: { id: "fp-tv", action: "block" } },
    change: { method: "DELETE", path: `${OFFICIAL}/firewall/policies/fp-tv` },
  },
  {
    tool: "unifi_create_port_forward",
    input: { name: "Web", port: "8443", to: "10.0.20.30", toPort: "443" },
    output: { created: { name: "Web", forwardTo: "10.0.20.30:443" } },
    change: {
      path: `${REST}/portforward`,
      body: {
        name: "Web",
        enabled: true,
        pfwd_interface: "wan",
        src: "any",
        dst_port: "8443",
        fwd: "10.0.20.30",
        fwd_port: "443",
        proto: "tcp",
        log: false,
      },
    },
  },
  {
    tool: "unifi_update_port_forward",
    input: { forward: "Print", port: "6310", state: "off" },
    output: {
      before: { port: "631", enabled: true },
      after: { port: "6310", enabled: false, forwardTo: "10.0.20.30:6310" },
    },
    change: {
      method: "PUT",
      path: `${REST}/portforward/p3`,
      body: {
        _id: "p3",
        name: "Print",
        enabled: false,
        pfwd_interface: "wan",
        src: "any",
        proto: "tcp_udp",
        dst_port: "6310",
        fwd: "10.0.20.30",
        fwd_port: "6310",
        log: true,
      },
    },
  },
  {
    tool: "unifi_delete_port_forward",
    input: { forward: "Print" },
    output: { deleted: { name: "Print" } },
    change: { method: "DELETE", path: `${REST}/portforward/p3` },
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
export const unifiCases = [...reads, ...changes, ...settings];
