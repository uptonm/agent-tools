import { firstText, textOf, type UnifiRecord } from "../../record";
import { isSameMac, isSameText, type Match } from "../find-one";
import { type Collection, FROM_STRANGERS } from "./collection";

const NAMES = ["name", "hostname", "user-hostname"];

const byMac: Match<UnifiRecord> = (record, ref) =>
  isSameMac(textOf(record, "mac"), ref);

const byName: Match<UnifiRecord> = (record, ref) =>
  NAMES.some((field) => isSameText(textOf(record, field), ref));

const byIp: Match<UnifiRecord> = ({ ip }, ref) => ip === ref;

/** Access points, switches and gateways. */
export const devices: Collection = {
  path: "stat/device",
  one: "device",
  key: "devices",
  row: (device) => ({
    name: firstText(device, "name", "mac"),
    mac: device.mac ?? null,
    ip: device.ip ?? null,
    type: device.type ?? null,
    model: device.model ?? null,
    version: device.version ?? null,
    connected: device.state === 1,
    updateAvailable: device.upgradable ?? null,
    uptimeSeconds: device.uptime ?? null,
    clients: device.num_sta ?? null,
  }),
  matches: [byMac, byName],
};

export const connectedClients: Collection = {
  path: "stat/sta",
  one: "connected client",
  notice: FROM_STRANGERS,
  key: "clients",
  row: (client) => ({
    name: firstText(client, ...NAMES, "mac"),
    mac: client.mac ?? null,
    ip: client.ip ?? null,
    network: client.network ?? null,
    wired: client.is_wired ?? null,
    wifi: client.essid ?? null,
    signal: client.signal ?? null,
    uptimeSeconds: client.uptime ?? null,
  }),
  matches: [byMac, byName, byIp],
};

/** Includes clients that are offline or blocked. Old addresses get reused, so they don't match. */
export const knownClients: Collection = {
  path: "stat/alluser",
  one: "known client",
  notice: FROM_STRANGERS,
  key: "clients",
  row: (client) => ({
    name: firstText(client, ...NAMES, "mac"),
    mac: client.mac ?? null,
    lastIp: client.last_ip ?? null,
    fixedIp: client.fixed_ip ?? null,
    blocked: client.blocked ?? false,
    lastSeen:
      typeof client.last_seen === "number"
        ? new Date(client.last_seen * 1000).toISOString()
        : null,
  }),
  matches: [byMac, byName],
};

/** Access points nearby that aren't part of this network. */
export const rogueAps: Collection = {
  path: "stat/rogueap",
  notice: FROM_STRANGERS,
  one: "nearby access point",
  key: "rogueAps",
  row: (ap) => ({
    name: textOf(ap, "essid"),
    bssid: ap.bssid ?? null,
    channel: ap.channel ?? null,
    signal: ap.signal ?? null,
    security: ap.security ?? null,
    isRogue: ap.is_rogue ?? null,
  }),
  matches: [byName],
};
