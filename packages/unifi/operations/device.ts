import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { UnifiClient } from "../client";
import { firstText, textOf } from "../record";
import { getFromCollection } from "./collections/collection";
import { devices } from "./collections/devices";
import { findOfficialPath } from "./find-official";

async function findDevice(client: UnifiClient, ref: string) {
  const device = await getFromCollection(client, devices, ref);
  const mac = textOf(device, "mac");
  return { device, mac, name: firstText(device, "name", "mac") };
}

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

export async function restartDevice(client: UnifiClient, ref: string) {
  const { mac, name } = await findDevice(client, ref);
  const path = await findOfficialPath(client, "devices", mac);
  await client.official.post(
    `${path}/actions`,
    { action: "RESTART" },
    z.unknown(),
  );
  return { device: name, mac, restarting: true };
}

/** Turns the power on one switch port off and on again. */
export async function powerCyclePort(
  client: UnifiClient,
  ref: string,
  port: number,
) {
  const { device, mac, name } = await findDevice(client, ref);
  if (device.type !== "usw") {
    throw new ToolError("invalid_input", `${name} is not a switch.`);
  }
  try {
    await client.command("devmgr", { cmd: "power-cycle", mac, port_idx: port });
  } catch (error) {
    // Some keys only work on the official API. A refusal changed nothing, so it's safe to ask again there.
    if (!(error instanceof ToolError) || !isRefusal(error)) throw error;
    const path = await findOfficialPath(client, "devices", mac);
    await client.official.post(
      `${path}/interfaces/ports/${port}/actions`,
      {
        action: "POWER_CYCLE",
      },
      z.unknown(),
    );
  }
  return { device: name, mac, port, powerCycled: true };
}

const isRefusal = ({ code }: ToolError) =>
  code === "unauthorized" || code === "not_found";
