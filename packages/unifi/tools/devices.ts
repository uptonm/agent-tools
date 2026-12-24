import { z } from "zod";
import { devices, rogueAps } from "../operations/collections/devices";
import {
  getDeviceStats,
  powerCyclePort,
  restartDevice,
} from "../operations/device";
import { defineUnifiTool } from "../unifi-tool";
import { getTool, listToolWithFull } from "./collection-tools";
import { deviceRef } from "./inputs";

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
    name: "unifi_get_device_stats",
    description:
      "Get a UniFi device's processor, memory, uptime and radio numbers as of now.",
    effect: "read",
    input: z.strictObject({ device: deviceRef }),
    run: ({ device }, client) => getDeviceStats(client, device),
  }),
  defineUnifiTool({
    name: "unifi_restart_device",
    description:
      "Restart a UniFi access point, switch or gateway. Everything connected through it goes offline for minutes. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({ device: deviceRef }),
    action: ({ device }) => `restart ${device}`,
    run: ({ device }, client) => restartDevice(client, device),
  }),
  defineUnifiTool({
    name: "unifi_power_cycle_port",
    description:
      "Turn the PoE power of one UniFi switch port off and on, which restarts what it powers. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({
      device: deviceRef,
      port: z.int().min(1).max(100).describe("The port's number, from 1."),
    }),
    action: ({ device, port }) => `power-cycle port ${port} of ${device}`,
    run: ({ device, port }, client) => powerCyclePort(client, device, port),
  }),
  listToolWithFull(rogueAps, {
    name: "unifi_list_rogue_aps",
    description:
      "List nearby Wi-Fi access points that UniFi sees but doesn't manage.",
  }),
];
