import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { SpotifyClient } from "../client";

export const deviceSchema = z
  .object({
    id: z.string().nullish(),
    name: z.string().default("(no name)"),
    type: z.string().optional(),
    is_active: z.boolean().default(false),
    is_restricted: z.boolean().default(false),
    supports_volume: z.boolean().optional(),
    volume_percent: z.number().nullish(),
  })
  .transform((device) => ({
    id: device.id ?? null,
    name: device.name,
    type: device.type,
    isActive: device.is_active,
    /** Without an ID, nobody can tell Spotify which one is meant. */
    canBeControlled: !device.is_restricted && Boolean(device.id),
    canSetVolume: device.supports_volume,
    volume: device.volume_percent ?? null,
  }));

const devicesSchema = z.object({ devices: z.array(deviceSchema) });

export const listDevices = async (client: SpotifyClient) =>
  (await client.get("/me/player/devices", {}, devicesSchema)).devices;

/** The ID of the one device with this ID or name. Refuses to guess. */
export async function findDevice(
  client: SpotifyClient,
  idOrName: string,
): Promise<string> {
  const devices = await listDevices(client);
  const wanted = idOrName.toLowerCase();
  const byId = devices.filter(({ id }) => id === idOrName);
  const found =
    byId.length > 0
      ? byId
      : devices.filter(({ name }) => name.toLowerCase() === wanted);
  const [device, ...others] = found;
  if (!device) {
    const names = devices.map(({ name }) => name).join(", ");
    throw new ToolError(
      "not_found",
      `Spotify isn't open on a device with that name or ID. ${names ? `It is on: ${names}.` : "It isn't open anywhere."}`,
    );
  }
  if (others.length > 0) {
    throw new ToolError(
      "ambiguous",
      "Several devices have that name. Pass an ID from spotify_list_devices.",
    );
  }
  if (!device.canBeControlled || !device.id) {
    throw new ToolError(
      "not_allowed",
      `Spotify doesn't let apps control ${device.name}.`,
    );
  }
  return device.id;
}
