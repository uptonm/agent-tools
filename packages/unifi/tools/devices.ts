import { z } from "zod";
import { devices, rogueAps } from "../operations/collections/devices";
import {
  getDeviceStats,
  planPowerCycle,
  planRestart,
} from "../operations/device";
import { listPorts } from "../operations/port-table";
import { defineUnifiChange, defineUnifiTool } from "../unifi-tool";
import { getTool, listToolWithFull } from "./collection-tools";
import { deviceRef, portNumber } from "./inputs";

export const deviceTools = [
  listToolWithFull(devices, {
    name: "unifi_list_devices",
    description:
      "List UniFi access points, switches and gateways, and whether each is connected.",
  }),
  getTool(devices, {
    name: "unifi_get_device",
    description:
      "Get everything UniFi has on one access point, switch or gateway, including its ports and radios. Long.",
    help: "The device's MAC address or exact name.",
  }),
  defineUnifiTool({
    name: "unifi_list_ports",
    description:
      "List the ports of one UniFi switch or gateway: what's in use, the profile, the power (PoE), and which access point or switch is on it.",
    effect: "read",
    input: z.strictObject({ device: deviceRef }),
    run: ({ device }, client) => listPorts(client, device),
  }),
  defineUnifiTool({
    name: "unifi_get_device_stats",
    description:
      "Get a UniFi device's processor, memory, uptime and radio numbers as of now.",
    effect: "read",
    input: z.strictObject({ device: deviceRef }),
    run: ({ device }, client) => getDeviceStats(client, device),
  }),
  defineUnifiChange({
    name: "unifi_restart_device",
    description:
      "Restart a UniFi access point, switch or gateway. Everything connected through it goes offline for minutes. Needs confirm: true.",
    effect: "destructive",
    careful: "Takes the network offline",
    input: z.strictObject({ device: deviceRef }),
    action: ({ device }) => `restart ${device}`,
    plan: ({ device }, context) => planRestart(context, device),
  }),
  defineUnifiChange({
    name: "unifi_power_cycle_port",
    description:
      "Turn the PoE power of one UniFi switch port off and on, which restarts what it powers. Needs confirm: true.",
    effect: "destructive",
    careful: "Cuts the power",
    input: z.strictObject({
      device: deviceRef,
      port: portNumber,
    }),
    action: ({ device, port }) => `power-cycle port ${port} of ${device}`,
    plan: ({ device, port }, context) => planPowerCycle(context, device, port),
  }),
  listToolWithFull(rogueAps, {
    name: "unifi_list_rogue_aps",
    description:
      "List nearby Wi-Fi access points that UniFi sees but doesn't manage.",
  }),
];
