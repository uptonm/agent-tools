import { z } from "zod";
import type { Address, SonosClient } from "../client";
import { wholeNumber } from "../xml";
import { readMetadata } from "./didl";
import { readCoordinator, readHousehold } from "./household";
import { formatTime } from "./time";

/** What Sonos says instead of a time it doesn't have. */
const time = z
  .string()
  .transform((value) => (value === "NOT_IMPLEMENTED" ? null : value || null));

const positionSchema = z.object({
  Track: wholeNumber,
  TrackDuration: time,
  TrackMetaData: z.string(),
  TrackURI: z.string(),
  RelTime: time,
});

const stateSchema = z.object({ CurrentTransportState: z.string() });

export const readPosition = (client: SonosClient, speaker: Address) =>
  client.call(speaker, "AVTransport", "GetPositionInfo", {}, positionSchema);

/** PLAYING, PAUSED_PLAYBACK, STOPPED, TRANSITIONING or NO_MEDIA_PRESENT. */
export async function readState(client: SonosClient, speaker: Address) {
  const { CurrentTransportState: state } = await client.call(
    speaker,
    "AVTransport",
    "GetTransportInfo",
    {},
    stateSchema,
  );
  return state;
}

/** Radio stations often send what is on as "Artist - Title". */
function whatIsOn(metadata: string) {
  const track = readMetadata(metadata);
  const onAir = track?.artist ? undefined : track?.onAir;
  const [, artist, title] = onAir?.match(/^(.+?) - (.+)$/) ?? [];
  return {
    title: title ?? onAir ?? track?.title ?? null,
    artist: artist ?? track?.artist ?? null,
    album: track?.album ?? null,
  };
}

async function readNowPlaying(client: SonosClient, coordinator: Address) {
  const [state, position] = await Promise.all([
    readState(client, coordinator),
    readPosition(client, coordinator),
  ]);
  return {
    room: coordinator.name,
    state,
    ...whatIsOn(position.TrackMetaData),
    uri: position.TrackURI || null,
    position: position.RelTime,
    duration: position.TrackDuration,
  };
}

/** For a room's group, or for every group. */
export async function getNowPlaying(client: SonosClient, room?: string) {
  const coordinators =
    room === undefined
      ? (await readHousehold(client)).groups.map((group) => group.coordinator)
      : [await readCoordinator(client, room)];
  return {
    groups: await Promise.all(
      coordinators.map((coordinator) => readNowPlaying(client, coordinator)),
    ),
  };
}

async function isPlaying(client: SonosClient, coordinator: Address) {
  const state = await readState(client, coordinator);
  return state === "PLAYING" || state === "TRANSITIONING";
}

export type TransportAction = "Play" | "Pause" | "Next" | "Previous";

/** Presses a button for a room's group, or for the only group. */
export async function press(
  client: SonosClient,
  action: TransportAction,
  room?: string,
) {
  const coordinator = await readCoordinator(client, room);
  const pressed = { room: coordinator.name, done: action.toLowerCase() };
  // A speaker refuses to pause when nothing plays, but then all is well.
  if (action === "Pause" && !(await isPlaying(client, coordinator))) {
    return pressed;
  }
  await client.tell(
    coordinator,
    "AVTransport",
    action,
    action === "Play" ? { Speed: 1 } : {},
  );
  return pressed;
}

export async function seek(client: SonosClient, room: string, seconds: number) {
  const coordinator = await readCoordinator(client, room);
  const position = formatTime(seconds);
  await client.tell(coordinator, "AVTransport", "Seek", {
    Unit: "REL_TIME",
    Target: position,
  });
  return { room: coordinator.name, position };
}
