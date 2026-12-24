import { z } from "zod";
import {
  planBlock,
  planGuestAccess,
  planGuestEnd,
  planReconnect,
  planUnblock,
} from "../operations/client-control";
import {
  planClientName,
  planFixedIp,
  planFixedIpRemoval,
} from "../operations/client-settings";
import {
  connectedClients,
  knownClients,
} from "../operations/collections/devices";
import { listGuests } from "../operations/guests";
import { defineUnifiChange, defineUnifiTool } from "../unifi-tool";
import { getTool, listToolWithFull } from "./collection-tools";
import { clientRef, ipv4, newName } from "./inputs";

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
  defineUnifiChange({
    name: "unifi_block_client",
    description:
      "Block a client from the UniFi network until it's unblocked. Needs confirm: true.",
    effect: "destructive",
    careful: "Locks a device out",
    input: z.strictObject({ client: clientRef }),
    action: ({ client }) => `block ${client}`,
    plan: ({ client }, context) => planBlock(context, client),
  }),
  defineUnifiChange({
    name: "unifi_unblock_client",
    description:
      "Let a blocked client back on the UniFi network. Needs confirm: true.",
    effect: "destructive",
    careful: "Lets a device in",
    input: z.strictObject({ client: clientRef }),
    action: ({ client }) => `unblock ${client}`,
    plan: ({ client }, context) => planUnblock(context, client),
  }),
  defineUnifiChange({
    name: "unifi_reconnect_client",
    description:
      "Kick a client off the UniFi network so it connects again. Needs confirm: true.",
    effect: "destructive",
    careful: "Cuts a device off",
    input: z.strictObject({ client: clientRef }),
    action: ({ client }) => `kick ${client}`,
    plan: ({ client }, context) => planReconnect(context, client),
  }),
  defineUnifiChange({
    name: "unifi_authorize_guest",
    description:
      "Let a connected client use the UniFi guest network without a voucher or password. Needs confirm: true.",
    effect: "destructive",
    careful: "Lets somebody in",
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
    plan: ({ client, minutes }, context) =>
      planGuestAccess(context, client, minutes),
  }),
  defineUnifiChange({
    name: "unifi_end_guest_access",
    description:
      "Take a connected client off the UniFi guest network. Needs confirm: true.",
    effect: "destructive",
    careful: "Locks somebody out",
    input: z.strictObject({ client: clientRef }),
    action: ({ client }) => `end the guest access of ${client}`,
    plan: ({ client }, context) => planGuestEnd(context, client),
  }),
  defineUnifiChange({
    name: "unifi_set_fixed_ip",
    description:
      "Give a UniFi client the same IP address every time it connects (a DHCP reservation). Needs confirm: true.",
    effect: "destructive",
    careful: "Can cut devices off",
    input: z.strictObject({
      client: clientRef,
      ip: ipv4.describe(
        "A free IPv4 address in the network that the client is on. unifi_list_networks has them.",
      ),
    }),
    action: ({ client, ip }) => `always give ${client} the address ${ip}`,
    plan: ({ client, ip }, context) => planFixedIp(context, client, ip),
  }),
  defineUnifiChange({
    name: "unifi_remove_fixed_ip",
    description:
      "Stop giving a UniFi client a fixed IP address, so it gets any free one. Needs confirm: true.",
    effect: "destructive",
    careful: "Can cut devices off",
    input: z.strictObject({ client: clientRef }),
    action: ({ client }) => `remove the fixed address of ${client}`,
    plan: ({ client }, context) => planFixedIpRemoval(context, client),
  }),
  defineUnifiChange({
    name: "unifi_rename_client",
    description:
      "Change what UniFi calls a client. Nothing changes for the client itself. Needs confirm: true.",
    effect: "destructive",
    careful: "Replaces what's there",
    input: z.strictObject({ client: clientRef, name: newName }),
    action: ({ client, name }) => `rename ${client} to ${name}`,
    plan: ({ client, name }, context) => planClientName(context, client, name),
  }),
  defineUnifiTool({
    name: "unifi_list_guests",
    description: "List who was let on the UniFi guest network, and until when.",
    effect: "read",
    input: z.strictObject({}),
    run: (_input, client) => listGuests(client),
  }),
];
