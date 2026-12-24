import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { UnifiContext } from "../context";
import { textOf, type UnifiRecord } from "../record";
import { connectedClients } from "./collections/devices";
import { findByName } from "./find-official";
import { isSameText } from "./find-one";
import { guardOwnMachine } from "./own-machine";
import { ALREADY, count, lines, type Plan, refuse } from "./plan";

/** Wi-Fi networks, through the official API. It takes one only as a whole, with its password. */

const PATH = "wifi/broadcasts";

const wifiSchema = z.object({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  securityConfiguration: z.object({ type: z.string() }),
});

const isOn = (client: UnifiRecord, wifi: string) =>
  client.is_wired !== true && isSameText(textOf(client, "essid"), wifi);

async function findWifi(context: UnifiContext, ref: string) {
  const { client } = context;
  const wifi = findByName(
    "Wi-Fi network",
    await client.official.list(PATH, wifiSchema),
    ref,
  );
  const clients = (await client.list(connectedClients.path)).filter((each) =>
    isOn(each, wifi.name),
  );
  return {
    ...wifi,
    path: `${PATH}/${pathPart(wifi.id)}`,
    now: `Now: ${wifi.name} is ${wifi.enabled ? "on" : "off"}, with ${count(clients.length, "client")} connected`,
  };
}

const guardOwnWifi = (context: UnifiContext, wifi: string) =>
  guardOwnMachine(
    context,
    `The machine at home is on the Wi-Fi network ${wifi}`,
    (connection) => isOn(connection, wifi),
  );

const isPersonal = (security: UnifiRecord) =>
  textOf(security, "type").endsWith("_PERSONAL");

/** Everything but what the controller itself keeps about it. */
function withoutOwnFields(wifi: UnifiRecord): UnifiRecord {
  const { id: _id, metadata: _metadata, ...rest } = wifi;
  return rest;
}

/** A password that came back hidden or not at all would become the new one. */
function guardPassword(wifi: UnifiRecord): void {
  const security: UnifiRecord = Object(wifi.securityConfiguration);
  if (!isPersonal(security)) return;
  const { presharedKeys } = security;
  const holders: UnifiRecord[] = Array.isArray(presharedKeys)
    ? presharedKeys
    : [security];
  const isMissing = (holder: UnifiRecord) =>
    /^[*•]*$/.test(textOf(holder, "passphrase"));
  if (!holders.some(isMissing)) return;
  throw new ToolError(
    "upstream",
    "UniFi didn't send this Wi-Fi network in full, so it can't be changed from here without losing its password. Nothing was changed.",
  );
}

export async function planWifiSwitch(
  context: UnifiContext,
  ref: string,
  state: "on" | "off",
): Promise<Plan> {
  const { name, enabled, path, now } = await findWifi(context, ref);
  const isEnabled = state === "on";
  if (enabled === isEnabled) throw refuse(ALREADY);
  const unsure = isEnabled ? undefined : await guardOwnWifi(context, name);
  return {
    description: lines(
      now,
      isEnabled
        ? "Would change: on"
        : "Would change: off, and everything on it loses its connection",
      unsure,
    ),
    async apply() {
      await context.client.official.edit(path, (wifi) => {
        guardPassword(wifi);
        return { ...withoutOwnFields(wifi), enabled: isEnabled };
      });
      return { wifi: name, enabled: isEnabled };
    },
  };
}

export async function planWifiPassword(
  context: UnifiContext,
  ref: string,
  password: string,
): Promise<Plan> {
  const wifi = await findWifi(context, ref);
  const { name, path, now, securityConfiguration } = wifi;
  if (!isPersonal(securityConfiguration)) {
    throw refuse(`${name} has no password of its own to change.`);
  }
  const unsure = await guardOwnWifi(context, name);
  return {
    description: lines(
      now,
      `Would change: a new password of ${count(password.length, "character")}. Everything on it loses its connection until it has the new one`,
      unsure,
    ),
    async apply() {
      await context.client.official.edit(path, (current) => {
        const security: UnifiRecord = Object(current.securityConfiguration);
        if (Array.isArray(security.presharedKeys)) {
          throw refuse(
            `${name} has a password for each network that it leads to. Change those in UniFi.`,
          );
        }
        return {
          ...withoutOwnFields(current),
          securityConfiguration: { ...security, passphrase: password },
        };
      });
      return { wifi: name, passwordChanged: true };
    },
  };
}
