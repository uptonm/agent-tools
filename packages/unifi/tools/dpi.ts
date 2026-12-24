import { z } from "zod";
import { dpiApps, dpiGroups } from "../operations/collections/profiles";
import { getClientDpi, getSiteDpi } from "../operations/dpi";
import { defineUnifiTool } from "../unifi-tool";
import { getTool, listTool } from "./collection-tools";
import { clientRef } from "./inputs";

/** The rules of deep packet inspection (DPI). */
export const dpiTools = [
  listTool(dpiApps, {
    name: "unifi_list_dpi_apps",
    description: "List the app rules in UniFi's traffic inspection (DPI).",
  }),
  getTool(dpiApps, {
    name: "unifi_get_dpi_app",
    description: "Get one app rule from UniFi's traffic inspection (DPI).",
  }),
  listTool(dpiGroups, {
    name: "unifi_list_dpi_groups",
    description: "List the app groups in UniFi's traffic inspection (DPI).",
  }),
  getTool(dpiGroups, {
    name: "unifi_get_dpi_group",
    description: "Get one app group from UniFi's traffic inspection (DPI).",
  }),
];

/** What was used, and by whom. */
export const trafficTools = [
  defineUnifiTool({
    name: "unifi_get_site_dpi",
    description: "Get traffic per app for the whole UniFi site.",
    effect: "read",
    input: z.strictObject({}),
    run: (_input, client) => getSiteDpi(client),
  }),
  defineUnifiTool({
    name: "unifi_get_client_dpi",
    description: "Get traffic per app for one UniFi client.",
    effect: "read",
    // What somebody at home does online.
    alwaysAsks: true,
    input: z.strictObject({ client: clientRef }),
    action: ({ client }) => `see which apps and sites ${client} uses`,
    run: (input, client) => getClientDpi(client, input.client),
  }),
];
