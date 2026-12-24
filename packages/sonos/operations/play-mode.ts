import { z } from "zod";
import type { Address, SonosClient } from "../client";
import { flag } from "../xml";
import { readCoordinator } from "./household";

export const REPEATS = ["off", "all", "one"] as const;
export type Repeat = (typeof REPEATS)[number];

/** Sonos keeps repeat and shuffle in one word. */
const MODES: Record<string, { repeat: Repeat; shuffle: boolean }> = {
  NORMAL: { repeat: "off", shuffle: false },
  REPEAT_ALL: { repeat: "all", shuffle: false },
  REPEAT_ONE: { repeat: "one", shuffle: false },
  SHUFFLE_NOREPEAT: { repeat: "off", shuffle: true },
  SHUFFLE: { repeat: "all", shuffle: true },
  SHUFFLE_REPEAT_ONE: { repeat: "one", shuffle: true },
};

/** The word as Sonos says it, and whether songs fade into each other. */
export async function readPlayMode(client: SonosClient, speaker: Address) {
  const [{ PlayMode: mode }, { CrossfadeMode: crossfade }] = await Promise.all([
    client.call(
      speaker,
      "AVTransport",
      "GetTransportSettings",
      {},
      z.object({ PlayMode: z.string() }),
    ),
    client.call(
      speaker,
      "AVTransport",
      "GetCrossfadeMode",
      {},
      z.object({ CrossfadeMode: flag }),
    ),
  ]);
  return { mode, crossfade };
}

export const changeMode = (
  client: SonosClient,
  speaker: Address,
  mode: string,
) => client.tell(speaker, "AVTransport", "SetPlayMode", { NewPlayMode: mode });

export const changeCrossfade = (
  client: SonosClient,
  speaker: Address,
  crossfade: boolean,
) =>
  client.tell(speaker, "AVTransport", "SetCrossfadeMode", {
    CrossfadeMode: crossfade,
  });

const readFlags = (mode: string) =>
  MODES[mode] ?? { repeat: "off" as const, shuffle: false };

export async function getPlayMode(client: SonosClient, room?: string) {
  const coordinator = await readCoordinator(client, room);
  const { mode, crossfade } = await readPlayMode(client, coordinator);
  return { room: coordinator.name, ...readFlags(mode), crossfade };
}

export interface PlayModeChanges {
  repeat?: Repeat;
  shuffle?: boolean;
  crossfade?: boolean;
}

/** Leaves alone what isn't given. */
export async function setPlayMode(
  client: SonosClient,
  room: string | undefined,
  { repeat, shuffle, crossfade }: PlayModeChanges,
) {
  const coordinator = await readCoordinator(client, room);
  const before = await readPlayMode(client, coordinator);
  const flags = readFlags(before.mode);
  const wanted = {
    repeat: repeat ?? flags.repeat,
    shuffle: shuffle ?? flags.shuffle,
  };
  const [mode = "NORMAL"] =
    Object.entries(MODES).find(
      ([, each]) =>
        each.repeat === wanted.repeat && each.shuffle === wanted.shuffle,
    ) ?? [];
  if (mode !== before.mode) await changeMode(client, coordinator, mode);
  if (crossfade !== undefined) {
    await changeCrossfade(client, coordinator, crossfade);
  }
  return {
    room: coordinator.name,
    ...wanted,
    crossfade: crossfade ?? before.crossfade,
    before: { ...flags, crossfade: before.crossfade },
  };
}
