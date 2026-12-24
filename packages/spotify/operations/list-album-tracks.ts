import type { SpotifyClient } from "../client";
import { hasMore, type Page } from "./page";
import { pageOf } from "./rows";
import { trackSchema } from "./track";

const tracksSchema = pageOf(trackSchema);

export async function listAlbumTracks(
  client: SpotifyClient,
  albumId: string,
  page: Page,
) {
  const path = `/albums/${albumId}/tracks`;
  const { items, total } = await client.get(path, { ...page }, tracksSchema);
  return { tracks: items, total, hasMore: hasMore(page, total) };
}
