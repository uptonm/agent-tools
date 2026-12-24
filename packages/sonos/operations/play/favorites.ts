import { ToolError } from "@agent-tools/internal";
import type { SonosClient } from "../../client";
import { browse, EVERYTHING, readMetadata } from "../didl";
import { readAnyone, readCoordinator, type Speaker } from "../household";
import { pickOne } from "../pick-one";
import { playNow } from "./playable";

const readFavorites = async (client: SonosClient, speaker: Speaker) =>
  (await browse(client, speaker, "FV:2", EVERYTHING)).entries;

/** What a favorite is. Its own class only says that it is a favorite. */
const classOf = (metadata: string | null) =>
  metadata ? (readMetadata(metadata)?.upnpClass ?? null) : null;

export async function listFavorites(client: SonosClient) {
  const favorites = await readFavorites(client, await readAnyone(client));
  return {
    favorites: favorites.map(({ id, title, uri, metadata }) => ({
      id,
      title,
      upnpClass: classOf(metadata),
      // Some are only a shortcut into a music service.
      canPlay: uri !== null,
    })),
  };
}

export async function playFavorite(
  client: SonosClient,
  name: string,
  room?: string,
) {
  const coordinator = await readCoordinator(client, room);
  const favorite = await findFavorite(client, coordinator, name);
  const played = await playNow(client, coordinator, {
    uri: favorite.uri,
    metadata: favorite.metadata,
    upnpClass: classOf(favorite.metadata) ?? undefined,
  });
  return { room: coordinator.name, favorite: favorite.title, ...played };
}

/** One that a speaker can play, with all it needs for that. */
export async function findFavorite(
  client: SonosClient,
  speaker: Speaker,
  name: string,
) {
  const { title, uri, metadata } = pickOne(
    "favorite",
    name,
    await readFavorites(client, speaker),
    ({ title }) => title ?? "",
  );
  if (!uri) {
    throw new ToolError(
      "invalid_input",
      `The favorite "${title}" is a shortcut that only opens in the Sonos app.`,
    );
  }
  return { title, uri, metadata: metadata ?? "" };
}
