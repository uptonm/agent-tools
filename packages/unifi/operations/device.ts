import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { UnifiClient } from "../client";
import type { UnifiContext } from "../context";
import { textOf } from "../record";
import { type FoundDevice, findDevice } from "./find-device";
import { findOfficialPath } from "./find-official";
import { guardOwnPort, warnOwnPath } from "./own-path";
import { ALREADY, count, lines, type Plan, refuse } from "./plan";
import { findPort } from "./port-table";

/** Processor, memory, uptime and radio numbers, as of now. */
export async function getDeviceStats(client: UnifiClient, ref: string) {
  const { mac, name } = await findDevice(client, ref);
  const path = await findOfficialPath(client, "devices", mac);
  const stats = await client.official.get(
    `${path}/statistics/latest`,
    z.looseObject({}),
  );
  return { device: name, mac, stats };
}

function describeDevice({ name, device }: FoundDevice) {
  const clients = Number(device.num_sta ?? 0);
  const state = device.state === 1 ? "connected" : "not connected";
  return `${name}, ${state}, with ${count(clients, "client")}`;
}

export async function planRestart(
  context: UnifiContext,
  ref: string,
): Promise<Plan> {
  const { client } = context;
  const found = await findDevice(client, ref);
  const { mac, name } = found;
  return {
    description: lines(
      `Now: ${describeDevice(found)}`,
      "Would change: restarts, and everything connected through it is offline for some minutes",
      await warnOwnPath(context, mac),
    ),
    async apply() {
      const path = await findOfficialPath(client, "devices", mac);
      await client.official.post(
        `${path}/actions`,
        { action: "RESTART" },
        z.unknown(),
      );
      return { device: name, mac, restarting: true };
    },
  };
}

export async function planFirmware(
  context: UnifiContext,
  ref: string,
): Promise<Plan> {
  const { client } = context;
  const found = await findDevice(client, ref);
  const { mac, name, device } = found;
  if (device.upgradable !== true) {
    throw refuse(`UniFi has no update for ${name}.`);
  }
  const from = textOf(device, "version");
  const to = textOf(device, "upgrade_to_firmware");
  return {
    description: lines(
      `Now: ${describeDevice(found)}, on version ${from || "unknown"}`,
      `Would change: updates to ${to || "the version that UniFi offers"}, and everything connected through it is offline for some minutes. There's no way back from here`,
      await warnOwnPath(context, mac),
    ),
    async apply() {
      await client.command("devmgr", { cmd: "upgrade", mac });
      return { device: name, mac, updating: true, from, to: to || null };
    },
  };
}

/** Turns the power on one switch port off and on again. */
export async function planPowerCycle(
  context: UnifiContext,
  ref: string,
  number: number,
): Promise<Plan> {
  const { client } = context;
  const found = await findPort(client, ref, number);
  const { mac, name, port, equipment } = found;
  const unsure = await guardOwnPort(context, found, number);
  if (port.power !== "on") {
    throw refuse(`Port ${number} of ${name} gives no power.`);
  }
  return {
    description: lines(
      `Now: port ${number} of ${name} (${port.name}) gives power${equipment ? ` to ${equipment}` : ""}`,
      "Would change: off and on again, which restarts what it powers",
      unsure,
    ),
    async apply() {
      await powerCycle(client, mac, number);
      return { device: name, mac, port: number, powerCycled: true };
    },
  };
}

async function powerCycle(client: UnifiClient, mac: string, port: number) {
  try {
    await client.command("devmgr", { cmd: "power-cycle", mac, port_idx: port });
  } catch (error) {
    // Some keys only work on the official API. A refusal changed nothing, so it's safe to ask again there.
    if (!(error instanceof ToolError) || !isRefusal(error)) throw error;
    const path = await findOfficialPath(client, "devices", mac);
    await client.official.post(
      `${path}/interfaces/ports/${port}/actions`,
      { action: "POWER_CYCLE" },
      z.unknown(),
    );
  }
}

const isRefusal = ({ code }: ToolError) =>
  code === "unauthorized" || code === "not_found";

const pathOf = (id: string) => `rest/device/${pathPart(id)}`;

/** Only what UniFi calls it. */
export async function planDeviceName(
  { client }: UnifiContext,
  ref: string,
  name: string,
): Promise<Plan> {
  const found = await findDevice(client, ref);
  if (found.name === name) throw refuse(ALREADY);
  return {
    description: lines(
      `Now: ${found.name} (${found.mac})`,
      `Would change: called ${name}`,
    ),
    async apply() {
      await client.change("PUT", pathOf(found.id), { name });
      return { device: name, mac: found.mac, before: found.name };
    },
  };
}

export const LIGHT = ["on", "off", "default"] as const;
type Light = (typeof LIGHT)[number];

const describeLight = (light: unknown) =>
  light === "on" || light === "off" ? light : "as the site's setting says";

export async function planLight(
  { client }: UnifiContext,
  ref: string,
  light: Light,
): Promise<Plan> {
  const { id, mac, name, device } = await findDevice(client, ref);
  const before = textOf(device, "led_override") || "default";
  if (before === light) throw refuse(ALREADY);
  return {
    description: lines(
      `Now: the light on ${name} is ${describeLight(before)}`,
      `Would change: ${describeLight(light)}`,
    ),
    async apply() {
      await client.change("PUT", pathOf(id), { led_override: light });
      return { device: name, mac, light, before };
    },
  };
}

/** Its light flashes until this is turned off again. */
export async function locateDevice(
  client: UnifiClient,
  ref: string,
  state: "on" | "off",
) {
  const { mac, name } = await findDevice(client, ref);
  const cmd = state === "on" ? "set-locate" : "unset-locate";
  await client.command("devmgr", { cmd, mac });
  return { device: name, mac, flashing: state === "on" };
}
