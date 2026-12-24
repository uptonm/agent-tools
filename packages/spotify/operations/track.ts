import { z } from "zod";
import { artistNames } from "./artist-names";

/** `uri` is what `play` commands take. A local file has no id to play. */
export const trackSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    artists: artistNames,
    // Missing from an album's own list of tracks.
    album: z
      .object({ name: z.string(), release_date: z.string().optional() })
      .optional(),
    duration_ms: z.number().optional(),
    explicit: z.boolean().optional(),
  })
  .transform((track) => ({
    kind: "track" as const,
    id: track.id,
    uri: `spotify:track:${track.id}`,
    title: track.name,
    artist: track.artists,
    album: track.album?.name,
    releaseDate: track.album?.release_date,
    durationMs: track.duration_ms,
    explicit: track.explicit,
  }));
