import type { SonosClient } from "../../client";
import { findRoom, readHousehold } from "../household";
import { ifSupported } from "../players";
import { load, start } from "./playable";

export interface LineIn {
  room: string;
  /** The room whose input to play. The room itself without one. */
  source?: string;
  tv: boolean;
}

export async function playLineIn(
  client: SonosClient,
  { room, source, tv }: LineIn,
) {
  const household = await readHousehold(client);
  const speaker = findRoom(household, room);
  const from = source === undefined ? speaker : findRoom(household, source);
  const uri = tv
    ? `x-sonos-htastream:${from.uuid}:spdif`
    : `x-rincon-stream:${from.uuid}`;
  await load(client, speaker, uri);
  // The input is chosen by now. Playing is refused while nothing comes in.
  const started = await ifSupported(start(client, speaker).then(() => true));
  return {
    room: speaker.name,
    source: from.name,
    input: tv ? "tv" : "line-in",
    playing: started ?? false,
  };
}
