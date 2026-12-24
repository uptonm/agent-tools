import type { Tool } from "@agent-tools/internal";
import { z } from "zod";
import type { UnifiClient } from "../client";
import {
  getController,
  getHealth,
  getSite,
  getSiteHealth,
} from "../operations/controller";
import { listLog } from "../operations/system-log";
import { defineUnifiTool } from "../unifi-tool";
import { limit } from "./inputs";

const readTool = (
  name: `unifi_${string}`,
  description: string,
  read: (client: UnifiClient) => Promise<unknown>,
): Tool =>
  defineUnifiTool({
    name,
    description,
    effect: "read",
    input: z.strictObject({}),
    run: (_input, client) => read(client),
  });

export const controllerTools = [
  readTool(
    "unifi_get_health",
    "Get one overview of the UniFi network: Wi-Fi score, usage, and how many devices are up.",
    getHealth,
  ),
  readTool(
    "unifi_get_site_health",
    "Get the state of each part of the UniFi network: internet, wired, Wi-Fi and VPN.",
    getSiteHealth,
  ),
  readTool(
    "unifi_get_site",
    "Get the UniFi site's name, ID and details.",
    getSite,
  ),
  readTool(
    "unifi_get_controller",
    "Get the UniFi controller's version, waiting updates, data retention and uptime.",
    getController,
  ),
  defineUnifiTool({
    name: "unifi_list_events",
    description:
      "List recent UniFi network events, newest first, each with a short title.",
    effect: "read",
    input: z.strictObject({ limit }),
    run: async (input, client) => ({
      events: await listLog(client, "all", input.limit),
    }),
  }),
  defineUnifiTool({
    name: "unifi_list_alarms",
    description:
      "List recent critical UniFi events, newest first, each with a short title.",
    effect: "read",
    input: z.strictObject({ limit }),
    run: async (input, client) => ({
      alarms: await listLog(client, "critical", input.limit),
    }),
  }),
];
