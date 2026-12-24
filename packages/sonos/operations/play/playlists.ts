import { ToolError } from "@agent-tools/internal";
import type { SonosClient } from "../../client";
import { browse, EVERYTHING, type Page } from "../didl";
import { readAnyone, readCoordinator, type Speaker } from "../household";
import { pickOne } from "../pick-one";
import { describeTrack } from "../queue";
import { playNow, toPlayable } from "./playable";

const readPlaylists = async (client: SonosClient, speaker: Speaker) =>
  (await browse(client, speaker, "SQ:", EVERYTHING)).entries;

const findPlaylist = async (
  client: SonosClient,
  speaker: Speaker,
  name: string,
) =>
  pickOne(
    "playlist",
    name,
    await readPlaylists(client, speaker),
    ({ title }) => title ?? "",
  );

export async function listPlaylists(client: SonosClient) {
  const playlists = await readPlaylists(client, await readAnyone(client));
  return {
    playlists: playlists.map(({ id, title, uri }) => ({
      id,
      name: title,
      uri,
    })),
  };
}

export async function getPlaylist(
  client: SonosClient,
  name: string,
  page: Page,
) {
  const speaker = await readAnyone(client);
  const { id, title } = await findPlaylist(client, speaker, name);
  const { entries, total } = await browse(client, speaker, id ?? "", page);
  return {
    playlist: { id, name: title },
    total,
    tracks: entries.map(describeTrack),
  };
}

export async function playPlaylist(
  client: SonosClient,
  name: string,
  room?: string,
) {
  const coordinator = await readCoordinator(client, room);
  const { title, uri } = await findPlaylist(client, coordinator, name);
  if (!uri) {
    throw new ToolError("upstream", `Sonos can't say how to play "${title}".`);
  }
  await playNow(
    client,
    coordinator,
    await toPlayable(client, coordinator, { uri }),
  );
  return { room: coordinator.name, playlist: title };
}
