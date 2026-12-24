import { z } from "zod";
import type { SpotifyClient } from "../client";
import { albumSchema } from "./album";
import { artistSchema } from "./artist";
import { inBatches } from "./in-batches";
import { playlistSchema } from "./playlist";
import { withTrack } from "./representative-track";
import { rowsOf } from "./rows";
import { trackSchema } from "./track";

export const SEARCH_TYPES = ["track", "album", "artist", "playlist"] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

/** The most Spotify sends of each type at once. */
const PAGE_SIZE = 10;
const OPEN_CALLS = 5;

/** Spotify only sends the types it was asked for. */
const found = <Row extends z.ZodType<{ id: string }>>(row: Row) =>
  z
    .object({ items: rowsOf(row) })
    .optional()
    .transform((page) => page?.items ?? []);

const resultsSchema = z.object({
  tracks: found(trackSchema),
  albums: found(albumSchema),
  artists: found(artistSchema),
  playlists: found(playlistSchema),
});

interface Search {
  query: string;
  types: readonly SearchType[];
  limit: number;
  market: string;
}

async function fetchResults(client: SpotifyClient, search: Search) {
  const { query, types, limit, market } = search;
  const offsets = limit > PAGE_SIZE ? [0, PAGE_SIZE] : [0];
  const pages = await Promise.all(
    offsets.map((offset) =>
      client.get(
        "/search",
        {
          q: query,
          type: types.join(","),
          market,
          limit: Math.min(PAGE_SIZE, limit - offset),
          offset,
        },
        resultsSchema,
      ),
    ),
  );
  return {
    tracks: pages.flatMap(({ tracks }) => tracks),
    albums: pages.flatMap(({ albums }) => albums),
    artists: pages.flatMap(({ artists }) => artists),
    playlists: pages.flatMap(({ playlists }) => playlists),
  };
}

export async function search(client: SpotifyClient, search: Search) {
  const { tracks, ...containers } = await fetchResults(client, search);
  const matches = await inBatches(
    [...containers.albums, ...containers.artists, ...containers.playlists],
    OPEN_CALLS,
    (match) => withTrack(client, match, search.market),
  );
  return {
    tracks,
    albums: matches.filter(({ kind }) => kind === "album"),
    artists: matches.filter(({ kind }) => kind === "artist"),
    playlists: matches.filter(({ kind }) => kind === "playlist"),
  };
}
