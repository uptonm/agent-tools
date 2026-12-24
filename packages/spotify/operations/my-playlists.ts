import { ToolError } from "@agent-tools/internal";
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
export async function createPlaylist(
  client: SpotifyClient,
  {
    tracks = [],
    ...details
  }: {
    name: string;
    description?: string | undefined;
    tracks?: readonly string[] | undefined;
  },
) {
  const made = await client.change(
    "POST",
    "/me/playlists",
    { body: { ...details, public: false } },
    playlistSchema,
  );
  if (tracks.length === 0) return made;
  try {
    await addToPlaylist(client, made.id, tracks, undefined);
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    throw new ToolError(
      error.code,
      `The playlist was made, but its tracks may be missing. Don't make it again: look at ${made.uri}, and add them with spotify_add_to_playlist. ${error.message}`,
      { cause: error },
    );
  }
  return { ...made, totalTracks: tracks.length };
}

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
