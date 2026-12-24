import type { SpotifyClient } from "../client";
import { findDevice } from "./devices";

/** Where to do it. Without one, Spotify takes the device that's in use. */
const on = async (client: SpotifyClient, device: string | undefined) => ({
  device_id: device && (await findDevice(client, device)),
});

const isTrack = (uri: string) => uri.startsWith("spotify:track:");

/** Plays tracks, or one album, artist or playlist. Without any, goes on where it stopped. */
export async function play(
  client: SpotifyClient,
  items: readonly string[],
  device: string | undefined,
) {
  const [first = ""] = items;
  const query = await on(client, device);
  const what = isTrack(first) ? { uris: items } : { context_uri: first };
  const body = items.length > 0 ? what : {};
  await client.change("PUT", "/me/player/play", { query, body });
  return { playing: true, items };
}

export async function pause(client: SpotifyClient, device: string | undefined) {
  const query = await on(client, device);
  await client.change("PUT", "/me/player/pause", { query });
  return { paused: true };
}

export async function skip(
  client: SpotifyClient,
  to: "next" | "previous",
  device: string | undefined,
) {
  const query = await on(client, device);
  await client.change("POST", `/me/player/${to}`, { query });
  return { skipped: to };
}

export async function setVolume(
  client: SpotifyClient,
  percent: number,
  device: string | undefined,
) {
  const query = { volume_percent: percent, ...(await on(client, device)) };
  await client.change("PUT", "/me/player/volume", { query });
  return { volume: percent };
}

export async function addToQueue(
  client: SpotifyClient,
  uri: string,
  device: string | undefined,
) {
  const query = { uri, ...(await on(client, device)) };
  await client.change("POST", "/me/player/queue", { query });
  return { queued: uri };
}

/** What's playing goes on there, and what's paused stays paused. */
export async function movePlayback(client: SpotifyClient, device: string) {
  const id = await findDevice(client, device);
  await client.change("PUT", "/me/player", { body: { device_ids: [id] } });
  return { movedTo: id };
}
