import type { SonosClient } from "../../client";
import { readCoordinator } from "../household";
import { asStream, type Given, playNow, toPlayable } from "./playable";
import { readSpotifyTrack } from "./spotify";

export async function playUri(client: SonosClient, room: string, given: Given) {
  const coordinator = await readCoordinator(client, room);
  const playable = await toPlayable(client, coordinator, {
    ...given,
    uri: readSpotifyTrack(given.uri) ? given.uri : asStream(given.uri),
  });
  const played = await playNow(client, coordinator, playable);
  return { room: coordinator.name, uri: playable.uri, ...played };
}
