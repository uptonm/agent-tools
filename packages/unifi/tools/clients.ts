import { z } from "zod";
import {
  authorizeGuest,
  blockClient,
  reconnectClient,
  unblockClient,
} from "../operations/client-control";
import {
  connectedClients,
  knownClients,
} from "../operations/collections/devices";
import { listGuests } from "../operations/guests";
import { defineUnifiTool } from "../unifi-tool";
import { getTool, listToolWithFull } from "./collection-tools";
import { clientRef } from "./inputs";

export const clientTools = [
  listToolWithFull(connectedClients, {
    name: "unifi_list_clients",
    description: "List the clients connected to UniFi right now.",
  }),
  listToolWithFull(knownClients, {
    name: "unifi_list_known_clients",
    description:
      "List every client UniFi has ever seen, including offline and blocked ones.",
  }),
  getTool(connectedClients, {
    name: "unifi_get_client",
    description:
      "Get everything UniFi has on one connected client: signal, channel, uptime and traffic.",
    help: "The client's MAC address, exact name or hostname, or IP address.",
  }),
  defineUnifiTool({
    name: "unifi_block_client",
    description:
      "Block a client from the UniFi network until it's unblocked. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({ client: clientRef }),
    action: ({ client }) => `block ${client}`,
    run: (input, client) => blockClient(client, input.client),
  }),
  defineUnifiTool({
    name: "unifi_unblock_client",
    description:
      "Let a blocked client back on the UniFi network. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({ client: clientRef }),
    action: ({ client }) => `unblock ${client}`,
    run: (input, client) => unblockClient(client, input.client),
  }),
  defineUnifiTool({
    name: "unifi_reconnect_client",
    description:
      "Kick a client off the UniFi network so it connects again. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({ client: clientRef }),
    action: ({ client }) => `kick ${client}`,
    run: (input, client) => reconnectClient(client, input.client),
  }),
  defineUnifiTool({
    name: "unifi_authorize_guest",
    description:
      "Let a connected client use the UniFi guest network without a voucher or password. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({
      client: clientRef,
      minutes: z
        .int()
        .min(1)
        .max(1_000_000)
        .optional()
        .describe("How long for. The site's own limit applies when missing."),
    }),
    action: ({ client, minutes }) =>
      `authorize ${client} as a guest for ${minutes ? `${minutes} minutes` : "as long as the site allows"}`,
    run: (input, client) => authorizeGuest(client, input.client, input.minutes),
  }),
  defineUnifiTool({
    name: "unifi_list_guests",
    description: "List who was let on the UniFi guest network, and until when.",
    effect: "read",
    input: z.strictObject({}),
    run: (_input, client) => listGuests(client),
  }),
];
