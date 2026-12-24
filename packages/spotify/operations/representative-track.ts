import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { SpotifyClient } from "../client";
import { listAlbumTracks } from "./list-album-tracks";
import { listPlaylistTracks } from "./list-playlist-tracks";

interface Container {
  kind: "album" | "artist" | "playlist";
  id: string;
}

interface Track {
  uri: string;
  title: string;
}

const artistTracksSchema = z.object({
  tracks: z.object({
    items: z.array(
      z
        .object({
          uri: z.string(),
          name: z.string(),
          artists: z.array(z.object({ id: z.string().nullish() })),
        })
        .nullable(),
    ),
  }),
});

/** Spotify no longer lists an artist's top tracks, so this searches by name. */
async function findArtistTrack(
  client: SpotifyClient,
  artist: { id: string; name: string },
  market: string,
): Promise<Track | undefined> {
  const q = `artist:"${artist.name.replaceAll('"', "")}"`;
  const query = { q, type: "track", market, limit: 10 };
  const { tracks } = await client.get("/search", query, artistTracksSchema);
  const track = tracks.items.find((item) =>
    item?.artists.some(({ id }) => id === artist.id),
  );
  return track ? { uri: track.uri, title: track.name } : undefined;
}

async function findTrack(
  client: SpotifyClient,
  container: Container & { name?: string },
  market: string,
): Promise<Track | undefined> {
  const { kind, id, name = "" } = container;
  const first = { market, limit: 1, offset: 0 };
  switch (kind) {
    case "album":
      return (await listAlbumTracks(client, id, first)).tracks[0];
    case "playlist":
      return (await listPlaylistTracks(client, id, first)).tracks[0];
    case "artist":
      return findArtistTrack(client, { id, name }, market);
  }
}

/**
 * Points an album, artist or playlist at a track that can be played. Without
 * one, `uri` stays its own, and `trackError` says why if Spotify refused.
 */
export async function withTrack<Match extends Container>(
  client: SpotifyClient,
  match: Match,
  market: string,
) {
  try {
    const track = await findTrack(client, match, market);
    if (!track) return match;
    return { ...match, uri: track.uri, trackTitle: track.title };
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    const { code, message } = error;
    return { ...match, trackError: { code, message } };
  }
}
