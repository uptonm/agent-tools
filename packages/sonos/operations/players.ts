import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { SonosClient } from "../client";
import {
  findRoom,
  type Household,
  readHousehold,
  type Speaker,
} from "./household";

const describeSpeaker = ({ groups }: Household, speaker: Speaker) => {
  const group = groups.find(({ members }) => members.includes(speaker));
  return {
    room: speaker.name,
    uuid: speaker.uuid,
    host: speaker.host,
    group: group?.members.map(({ name }) => name) ?? [],
    isCoordinator: group?.coordinator === speaker,
    isHidden: speaker.hidden,
  };
};

export async function listPlayers(client: SonosClient) {
  const household = await readHousehold(client);
  return {
    players: household.speakers.map((speaker) =>
      describeSpeaker(household, speaker),
    ),
  };
}

const zoneInfoSchema = z.object({
  SerialNumber: z.string(),
  SoftwareVersion: z.string(),
  HardwareVersion: z.string(),
  MACAddress: z.string(),
});

const deviceSchema = z.object({
  root: z.object({
    device: z.object({
      manufacturer: z.string().optional(),
      modelName: z.string().optional(),
      modelNumber: z.string().optional(),
    }),
  }),
});

/** Not every model answers every question. Its error is then one missing field. */
export const ifSupported = <Value>(asked: Promise<Value>) =>
  asked.catch((error) => {
    if (error instanceof ToolError) return undefined;
    throw error;
  });

export async function getPlayer(client: SonosClient, room: string) {
  const household = await readHousehold(client);
  const speaker = findRoom(household, room);
  const ask = <Schema extends z.ZodType>(action: string, answer: Schema) =>
    ifSupported(client.call(speaker, "DeviceProperties", action, {}, answer));
  const [zone, led, icon, description] = await Promise.all([
    ask("GetZoneInfo", zoneInfoSchema),
    ask("GetLEDState", z.object({ CurrentLEDState: z.string() })),
    ask("GetZoneAttributes", z.object({ CurrentIcon: z.string() })),
    ifSupported(client.describe(speaker, deviceSchema)),
  ]);
  if (!zone && !led && !icon && !description) {
    throw new ToolError("upstream", `${speaker.name} did not answer.`);
  }
  const device = description?.root.device;
  return {
    player: {
      ...describeSpeaker(household, speaker),
      model: device?.modelName ?? null,
      modelNumber: device?.modelNumber ?? null,
      manufacturer: device?.manufacturer ?? null,
      serial: zone?.SerialNumber ?? null,
      softwareVersion: zone?.SoftwareVersion ?? null,
      hardwareVersion: zone?.HardwareVersion ?? null,
      mac: zone?.MACAddress ?? null,
      ledOn: led ? led.CurrentLEDState === "On" : null,
      icon: icon?.CurrentIcon || null,
    },
  };
}
