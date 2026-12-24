import type { Address, SonosClient } from "../../client";
import { writeMetadata } from "../didl";
import { ifSupported } from "../players";
import { enqueue } from "./enqueue";
import { recognize } from "./known-uris";
import { readSpotifyTrack, spotifyTrackUri } from "./spotify";

/** Something a speaker can play. `uri` is in the form it goes to the speaker. */
export interface Playable {
  uri: string;
  metadata: string;
  upnpClass?: string;
}

/** These carry an address or another speaker, whose colons Sonos wants as they are. */
const KEEPS_COLONS =
  /^(https?|aac|hls-radio|file|x-rincon|x-rincon-queue|x-rincon-stream|x-rincon-mp3radio|x-sonos-htastream):/;

/** A URI from a person, or made here, in the form Sonos wants. One from a speaker already is. */
export function toWire(uri: string): string {
  const safe = uri.trim().replaceAll(" ", "%20");
  if (KEEPS_COLONS.test(safe)) return safe;
  const [scheme, ...rest] = safe.split(":");
  return `${scheme}:${rest.join("%3a")}`;
}

/** Sonos can't tell whether a link ever ends, so it plays them all like radio. */
export const asStream = (link: string) =>
  link.replace(/^https?:/i, "x-rincon-mp3radio:");

export interface Given {
  uri: string;
  spotifyAccount?: number;
}

export async function toPlayable(
  client: SonosClient,
  speaker: Address,
  { uri: given, spotifyAccount }: Given,
): Promise<Playable> {
  const track = readSpotifyTrack(given);
  if (track) {
    const uri = await spotifyTrackUri(client, speaker, track, spotifyAccount);
    return { uri: toWire(uri), metadata: "" };
  }
  const { uri, description } = recognize(given);
  return {
    uri: toWire(uri),
    metadata: description ? writeMetadata(description) : "",
    upnpClass: description?.upnpClass,
  };
}

/** Albums, playlists and Spotify only play from the queue. */
const needsQueue = ({ uri, upnpClass = "" }: Playable) =>
  upnpClass.startsWith("object.container") ||
  /^(x-rincon-cpcontainer|x-rincon-playlist|x-sonos-spotify):/.test(uri) ||
  uri.includes("savedqueues.rsq#");

export const queueOf = (uuid: string) => `x-rincon-queue:${uuid}#0`;

export const load = (
  client: SonosClient,
  speaker: Address,
  uri: string,
  metadata = "",
) =>
  client.tell(speaker, "AVTransport", "SetAVTransportURI", {
    CurrentURI: uri,
    CurrentURIMetaData: metadata,
  });

export const start = (client: SonosClient, speaker: Address) =>
  client.tell(speaker, "AVTransport", "Play", { Speed: 1 });

export const seekToTrack = (
  client: SonosClient,
  speaker: Address,
  position: number,
) =>
  client.tell(speaker, "AVTransport", "Seek", {
    Unit: "TRACK_NR",
    Target: position,
  });

/** Plays this instead of what was on. What needs the queue replaces it. */
export async function playNow(
  client: SonosClient,
  speaker: Address & { uuid: string },
  playable: Playable,
): Promise<{ replacedQueue: boolean }> {
  if (!needsQueue(playable)) {
    await load(client, speaker, playable.uri, playable.metadata);
    await start(client, speaker);
    return { replacedQueue: false };
  }
  // Some speakers refuse to clear a queue that is already empty.
  await ifSupported(
    client.tell(speaker, "AVTransport", "RemoveAllTracksFromQueue"),
  );
  await load(client, speaker, queueOf(speaker.uuid));
  const { firstPosition } = await enqueue(client, speaker, playable);
  await seekToTrack(client, speaker, firstPosition);
  await start(client, speaker);
  return { replacedQueue: true };
}
