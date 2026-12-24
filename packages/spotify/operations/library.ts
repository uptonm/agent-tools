import { z } from "zod";
import type { SpotifyClient } from "../client";
import { trackSchema } from "./track";

const likedSchema = z.object({
  items: z.array(
    z.object({ added_at: z.string().optional(), track: trackSchema.nullish() }),
  ),
  total: z.number(),
});

/** The newest first. */
export async function listLikedSongs(
  client: SpotifyClient,
  page: { limit: number; offset: number },
) {
  const { items, total } = await client.get("/me/tracks", page, likedSchema);
  return {
    tracks: items.flatMap(({ added_at, track }) =>
      track ? [{ ...track, likedAt: added_at }] : [],
    ),
    total,
    hasMore: page.offset + page.limit < total,
  };
}

/** Songs, albums and artists alike. Spotify calls following an artist the same. */
const LIBRARY = "/me/library";

/** Which of these the user saved already, in the same order. */
export const areSaved = (client: SpotifyClient, uris: readonly string[]) =>
  client.get(
    `${LIBRARY}/contains`,
    { uris: uris.join(",") },
    z.array(z.boolean()),
  );

export async function save(client: SpotifyClient, uris: readonly string[]) {
  await client.change("PUT", LIBRARY, { query: { uris: uris.join(",") } });
  return { saved: uris };
}

export async function unsave(client: SpotifyClient, uris: readonly string[]) {
  await client.change("DELETE", LIBRARY, { query: { uris: uris.join(",") } });
  return { removed: uris };
}
