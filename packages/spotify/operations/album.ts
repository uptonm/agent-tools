import { z } from "zod";
import { artistNames } from "./artist-names";

export const albumSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    artists: artistNames,
    release_date: z.string().optional(),
    total_tracks: z.number().optional(),
    album_type: z.string().optional(),
  })
  .transform((album) => ({
    kind: "album" as const,
    id: album.id,
    uri: `spotify:album:${album.id}`,
    title: album.name,
    artist: album.artists,
    releaseDate: album.release_date,
    totalTracks: album.total_tracks,
    albumType: album.album_type,
  }));
