import { z } from "zod";
import type { SpotifyClient } from "../client";
import { hasMore, type Page } from "./page";
import { trackSchema } from "./track";

/** A podcast episode, or a file on the owner's computer. */
const unplayableSchema = z
  .union([
    z.object({ type: z.literal("episode") }),
    z.object({ id: z.null().optional() }),
  ])
  .transform(() => null);

const entrySchema = z.object({
  item: z.union([unplayableSchema, trackSchema]).nullish(),
});

const entriesSchema = z.object({
  items: z.array(entrySchema.nullable()),
  total: z.number(),
});

export async function listPlaylistTracks(
  client: SpotifyClient,
  playlistId: string,
  page: Page,
) {
  const path = `/playlists/${playlistId}/items`;
  const { items, total } = await client.get(path, { ...page }, entriesSchema);
  return {
    tracks: items.flatMap((entry) => entry?.item ?? []),
    total,
    hasMore: hasMore(page, total),
  };
}
