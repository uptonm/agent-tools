import { textOf, type UnifiRecord } from "../../record";
import { isPartOf, isSameText } from "../find-one";
import { byIdOrName, byText, type Collection } from "./collection";

/** Settings that others refer to by name, with little else to list. */

const nameOnly = (record: UnifiRecord) => ({ name: textOf(record, "name") });

/** The controller writes "no limit" as -1. */
function speedOf(kbps: unknown): string | null {
  if (typeof kbps !== "number") return null;
  return kbps < 0 ? "unlimited" : `${kbps} Kbps`;
}

export const portProfiles: Collection = {
  path: "rest/portconf",
  one: "port profile",
  key: "portProfiles",
  row: (profile) => ({
    name: textOf(profile, "name"),
    poe: profile.poe_mode ?? null,
  }),
  matches: byIdOrName,
};

export const wlanGroups: Collection = {
  path: "rest/wlangroup",
  one: "Wi-Fi group",
  key: "wlanGroups",
  row: nameOnly,
  matches: byIdOrName,
};

export const userGroups: Collection = {
  path: "rest/usergroup",
  one: "user group",
  key: "userGroups",
  row: (group) => ({
    name: textOf(group, "name"),
    down: speedOf(group.qos_rate_max_down),
    up: speedOf(group.qos_rate_max_up),
  }),
  matches: byIdOrName,
};

export const radiusProfiles: Collection = {
  path: "rest/radiusprofile",
  one: "RADIUS profile",
  key: "radiusProfiles",
  row: nameOnly,
  matches: byIdOrName,
};

export const radiusAccounts: Collection = {
  path: "rest/account",
  one: "RADIUS account",
  key: "radiusAccounts",
  row: nameOnly,
  matches: byIdOrName,
};

export const routes: Collection = {
  path: "rest/routing",
  one: "static route",
  key: "routes",
  row: nameOnly,
  matches: byIdOrName,
};

export const dpiApps: Collection = {
  path: "rest/dpiapp",
  one: "DPI app",
  key: "dpiApps",
  row: nameOnly,
  matches: byIdOrName,
};

export const dpiGroups: Collection = {
  path: "rest/dpigroup",
  one: "DPI group",
  key: "dpiGroups",
  row: nameOnly,
  matches: byIdOrName,
};

export const dynamicDns: Collection = {
  path: "rest/dynamicdns",
  one: "dynamic DNS entry",
  key: "dynamicDns",
  row: ({ service, hostname }) => ({
    service: service ?? null,
    hostname: hostname ?? null,
  }),
  order: byText("service"),
  matches: byIdOrName,
};

export const settings: Collection = {
  path: "rest/setting",
  one: "settings section",
  key: "settings",
  row: (section) => ({ key: textOf(section, "key") }),
  order: byText("key"),
  matches: [
    (section, ref) => isSameText(textOf(section, "key"), ref),
    (section, ref) => isPartOf(ref, textOf(section, "key")),
  ],
};
