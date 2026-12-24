import type { Tool } from "@agent-tools/internal";
import { z } from "zod";
import {
  LIGHT,
  locateDevice,
  planDeviceName,
  planFirmware,
  planLight,
} from "../operations/device";
import {
  listDnsNames,
  planDnsName,
  planDnsNameDeletion,
} from "../operations/dns-names";
import {
  NO_PROFILE,
  planPortPower,
  planPortProfile,
} from "../operations/ports";
import { planWifiPassword, planWifiSwitch } from "../operations/wifi";
import { defineUnifiChange, defineUnifiTool } from "../unifi-tool";
import { deviceRef, newName, onOff, portNumber, text } from "./inputs";

/** Wi-Fi, names at home, switch ports and UniFi's own devices. */

const wifiRef = text().describe(
  "The Wi-Fi network's exact name. unifi_list_wlans has them.",
);

const wifiTools = [
  defineUnifiChange({
    name: "unifi_switch_wlan",
    description:
      "Turn a UniFi Wi-Fi network on or off. Off disconnects everything on it. Needs confirm: true.",
    effect: "destructive",
    careful: "Takes the network offline",
    input: z.strictObject({ wlan: wifiRef, state: onOff }),
    action: ({ wlan, state }) => `turn the Wi-Fi network ${wlan} ${state}`,
    plan: ({ wlan, state }, context) => planWifiSwitch(context, wlan, state),
  }),
  defineUnifiChange({
    name: "unifi_change_wlan_password",
    description:
      "Set a new password for a UniFi Wi-Fi network. Everything on it has to connect again with the new one. Needs confirm: true.",
    effect: "destructive",
    careful: "Locks devices out",
    secretInputs: ["password"],
    input: z.strictObject({
      wlan: wifiRef,
      // As it's typed, because a space can be a part of it.
      password: z
        .string()
        .regex(/^[ -~]{8,63}$/, "8 to 63 letters, digits and usual signs.")
        .describe("The new password: 8 to 63 characters."),
    }),
    action: ({ wlan }) =>
      `change the password of the Wi-Fi network ${wlan}, which disconnects everything on it`,
    plan: ({ wlan, password }, context) =>
      planWifiPassword(context, wlan, password),
  }),
];

const HOST_NAME =
  /^(?=.{1,127}$)([a-z0-9_]([a-z0-9_-]*[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]*[a-z0-9])?\.?$/i;

/** One kind of input, because a CLI flag can't be of several. */
const isPlace = (place: string) =>
  /^[\d.]+$/.test(place)
    ? z.ipv4().safeParse(place).success
    : z.ipv6().safeParse(place).success || HOST_NAME.test(place);

const nameTools = [
  defineUnifiTool({
    name: "unifi_list_dns_names",
    description:
      "List the names that UniFi answers for at home (local DNS), with their IDs and where they lead.",
    effect: "read",
    input: z.strictObject({}),
    run: (_input, client) => listDnsNames(client),
  }),
  defineUnifiChange({
    name: "unifi_create_dns_name",
    description:
      "Make a name lead to an address at home (local DNS). It only works on the home network. Needs confirm: true.",
    effect: "destructive",
    careful: "Changes a live address",
    input: z.strictObject({
      name: text()
        .regex(HOST_NAME, "A full name, such as nas.home.arpa.")
        .describe("The full name, such as nas.home.arpa."),
      leadsTo: text()
        .refine(isPlace, "Must be an IP address, or a name such as nas.lan.")
        .describe("An IP address, or another name."),
    }),
    action: ({ name, leadsTo }) => `make ${name} lead to ${leadsTo} at home`,
    plan: (input, context) => planDnsName(context, input),
  }),
  defineUnifiChange({
    name: "unifi_delete_dns_name",
    description:
      "Delete a name that UniFi answers for at home. Needs confirm: true.",
    effect: "destructive",
    careful: "Takes an address offline",
    input: z.strictObject({
      id: text().describe("The name's ID, from unifi_list_dns_names."),
    }),
    action: ({ id }) => `delete the local DNS name ${id}`,
    plan: ({ id }, context) => planDnsNameDeletion(context, id),
  }),
];

const portTools = [
  defineUnifiChange({
    name: "unifi_set_port_profile",
    description:
      "Give a UniFi switch port another profile, which decides its network and VLANs. Needs confirm: true.",
    effect: "destructive",
    careful: "Can cut devices off",
    input: z.strictObject({
      device: deviceRef,
      port: portNumber,
      profile: text().describe(
        `The profile's exact name or ID, from unifi_list_port_profiles, or "${NO_PROFILE}" for none.`,
      ),
    }),
    action: ({ device, port, profile }) =>
      `give port ${port} of ${device} the profile ${profile}`,
    plan: ({ device, port, profile }, context) =>
      planPortProfile(context, device, port, profile),
  }),
  defineUnifiChange({
    name: "unifi_set_port_power",
    description:
      "Turn the power (PoE) of a UniFi switch port on or off. Off turns off what it powers, until it's on again. Needs confirm: true.",
    effect: "destructive",
    careful: "Cuts the power",
    input: z.strictObject({
      device: deviceRef,
      port: portNumber,
      power: onOff,
    }),
    action: ({ device, port, power }) =>
      `turn the power of port ${port} of ${device} ${power}`,
    plan: ({ device, port, power }, context) =>
      planPortPower(context, device, port, power),
  }),
];

const equipmentTools = [
  defineUnifiChange({
    name: "unifi_update_device",
    description:
      "Install the firmware update that UniFi has for an access point, switch or gateway. Everything connected through it goes offline for minutes. Needs confirm: true.",
    effect: "destructive",
    careful: "Takes the network offline",
    input: z.strictObject({ device: deviceRef }),
    action: ({ device }) => `update the firmware of ${device}`,
    plan: ({ device }, context) => planFirmware(context, device),
  }),
  defineUnifiChange({
    name: "unifi_rename_device",
    description:
      "Change what UniFi calls an access point, switch or gateway. Needs confirm: true.",
    effect: "destructive",
    careful: false,
    input: z.strictObject({ device: deviceRef, name: newName }),
    action: ({ device, name }) => `rename ${device} to ${name}`,
    plan: ({ device, name }, context) => planDeviceName(context, device, name),
  }),
  defineUnifiChange({
    name: "unifi_set_device_light",
    description:
      "Turn the light on a UniFi access point or switch on or off, or leave it to the site's setting. Needs confirm: true.",
    effect: "destructive",
    careful: false,
    input: z.strictObject({
      device: deviceRef,
      light: z.enum(LIGHT).describe("default follows the site's setting."),
    }),
    action: ({ device, light }) => `set the light of ${device} to ${light}`,
    plan: ({ device, light }, context) => planLight(context, device, light),
  }),
  defineUnifiTool({
    name: "unifi_locate_device",
    description:
      "Make the light on a UniFi access point, switch or gateway flash, to find it. Nothing goes offline. Needs confirm: true.",
    effect: "destructive",
    careful: false,
    input: z.strictObject({
      device: deviceRef,
      state: onOff.default("on").describe("off stops the flashing."),
    }),
    action: ({ device, state }) =>
      state === "on"
        ? `flash the light of ${device}`
        : `stop flashing ${device}`,
    run: ({ device, state }, client) => locateDevice(client, device, state),
  }),
];

export const settingsTools: Tool[] = [
  ...wifiTools,
  ...nameTools,
  ...portTools,
  ...equipmentTools,
];
