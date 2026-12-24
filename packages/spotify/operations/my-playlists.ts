import { z } from "zod";
import type { SpotifyClient } from "../client";
import { playlistSchema } from "./playlist";
import { pageOf } from "./rows";

/** Those that the user made, and those that they follow. */
export async function listMyPlaylists(
  client: SpotifyClient,
  page: { limit: number; offset: number },
) {
  const { items, total } = await client.get(
    "/me/playlists",
    page,
    pageOf(playlistSchema),
  );
  return {
    playlists: items,
    total,
    hasMore: page.offset + page.limit < total,
  };
}

/** Always private, because a public one is on the user's profile. */
export const createPlaylist = (
  client: SpotifyClient,
  details: { name: string; description?: string | undefined },
) =>
  client.change(
    "POST",
    "/me/playlists",
    { body: { ...details, public: false } },
    playlistSchema,
  );

export async function updatePlaylist(
  client: SpotifyClient,
  id: string,
  details: { name?: string | undefined; description?: string | undefined },
) {
  await client.change("PUT", `/playlists/${id}`, { body: details });
  return { updated: true, id };
}

const doneSchema = z.object({ snapshot_id: z.string().optional() });

export async function addToPlaylist(
  client: SpotifyClient,
  id: string,
  uris: readonly string[],
  position: number | undefined,
) {
  const body = { uris, position };
  await client.change("POST", `/playlists/${id}/items`, { body }, doneSchema);
  return { added: uris.length, id };
}

/** Spotify takes out every copy of a track. */
export async function removeFromPlaylist(
  client: SpotifyClient,
  id: string,
  uris: readonly string[],
) {
  const body = { items: uris.map((uri) => ({ uri })) };
  await client.change("DELETE", `/playlists/${id}/items`, { body }, doneSchema);
  return { removed: uris.length, id };
}
