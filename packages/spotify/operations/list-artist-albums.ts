import type { z } from "zod";
import type { SpotifyClient } from "../client";
import { albumSchema } from "./album";
import { hasMore, type Page } from "./page";
import { pageOf } from "./rows";

/** The most Spotify sends at once here. */
const PAGE_SIZE = 10;

const albumsSchema = pageOf(albumSchema);

export async function listArtistAlbums(
  client: SpotifyClient,
  artistId: string,
  page: Page,
) {
  const { market, offset } = page;
  const path = `/artists/${artistId}/albums`;
  const end = offset + page.limit;
  const albums: z.output<typeof albumSchema>[] = [];
  let total = Number.POSITIVE_INFINITY;
  for (let at = offset; at < Math.min(end, total); at += PAGE_SIZE) {
    const query = { market, offset: at, limit: Math.min(PAGE_SIZE, end - at) };
    const found = await client.get(path, query, albumsSchema);
    albums.push(...found.items);
    total = found.total;
  }
  return { albums, total, hasMore: hasMore(page, total) };
}
