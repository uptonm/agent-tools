import { z } from "zod";

/** Spotify only sends genres, popularity and followers to Business apps. */
export const artistSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    genres: z.array(z.string()).optional(),
    popularity: z.number().optional(),
    followers: z.object({ total: z.number() }).optional(),
  })
  .transform((artist) => ({
    kind: "artist" as const,
    id: artist.id,
    uri: `spotify:artist:${artist.id}`,
    name: artist.name,
    genres: artist.genres,
    popularity: artist.popularity,
    followers: artist.followers?.total,
  }));
