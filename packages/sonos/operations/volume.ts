import { z } from "zod";
import type { Address, SonosClient } from "../client";
import { flag, wholeNumber } from "../xml";
import { readCoordinator, readRoom } from "./household";

export const MUTE_STATES = ["on", "off", "toggle"] as const;
export type MuteState = (typeof MUTE_STATES)[number];

const volumeSchema = z.object({ CurrentVolume: wholeNumber });
const muteSchema = z.object({ CurrentMute: flag });

/** LF and RF are the left and right side of a stereo room. */
export type Channel = "Master" | "LF" | "RF";

export async function readVolume(
  client: SonosClient,
  speaker: Address,
  Channel: Channel = "Master",
): Promise<number> {
  const { CurrentVolume } = await client.call(
    speaker,
    "RenderingControl",
    "GetVolume",
    { Channel },
    volumeSchema,
  );
  return CurrentVolume;
}

export const changeVolume = (
  client: SonosClient,
  speaker: Address,
  volume: number,
  Channel: Channel = "Master",
) =>
  client.tell(speaker, "RenderingControl", "SetVolume", {
    Channel,
    DesiredVolume: volume,
  });

export async function readMute(client: SonosClient, speaker: Address) {
  const { CurrentMute } = await client.call(
    speaker,
    "RenderingControl",
    "GetMute",
    { Channel: "Master" },
    muteSchema,
  );
  return CurrentMute;
}

export async function getVolume(client: SonosClient, room: string) {
  const speaker = await readRoom(client, room);
  const [volume, muted] = await Promise.all([
    readVolume(client, speaker),
    readMute(client, speaker),
  ]);
  return { room: speaker.name, volume, muted };
}

export async function setVolume(
  client: SonosClient,
  room: string,
  volume: number,
) {
  const speaker = await readRoom(client, room);
  const before = await readVolume(client, speaker);
  await changeVolume(client, speaker, volume);
  return { room: speaker.name, volume, before };
}

export async function setMute(
  client: SonosClient,
  room: string,
  state: MuteState,
) {
  const speaker = await readRoom(client, room);
  const muted =
    state === "toggle" ? !(await readMute(client, speaker)) : state === "on";
  await client.tell(speaker, "RenderingControl", "SetMute", {
    Channel: "Master",
    DesiredMute: muted,
  });
  return { room: speaker.name, muted };
}

const readGroupVolume = async (client: SonosClient, coordinator: Address) => {
  const { CurrentVolume } = await client.call(
    coordinator,
    "GroupRenderingControl",
    "GetGroupVolume",
    {},
    volumeSchema,
  );
  return CurrentVolume;
};

export async function getGroupVolume(client: SonosClient, room?: string) {
  const coordinator = await readCoordinator(client, room);
  return {
    coordinator: coordinator.name,
    volume: await readGroupVolume(client, coordinator),
  };
}

export async function setGroupVolume(
  client: SonosClient,
  room: string,
  volume: number,
) {
  const coordinator = await readCoordinator(client, room);
  const before = await readGroupVolume(client, coordinator);
  // Speakers keep their differences as they were at the last snapshot.
  await client.tell(
    coordinator,
    "GroupRenderingControl",
    "SnapshotGroupVolume",
  );
  await client.tell(coordinator, "GroupRenderingControl", "SetGroupVolume", {
    DesiredVolume: volume,
  });
  return { coordinator: coordinator.name, volume, before };
}

export async function setGroupMute(
  client: SonosClient,
  room: string,
  state: MuteState,
) {
  const coordinator = await readCoordinator(client, room);
  let muted = state === "on";
  if (state === "toggle") {
    const { CurrentMute } = await client.call(
      coordinator,
      "GroupRenderingControl",
      "GetGroupMute",
      {},
      muteSchema,
    );
    muted = !CurrentMute;
  }
  await client.tell(coordinator, "GroupRenderingControl", "SetGroupMute", {
    DesiredMute: muted,
  });
  return { coordinator: coordinator.name, muted };
}
