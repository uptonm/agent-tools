import { z } from "zod";

export const playlistSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    owner: z
      .object({
        id: z.string().optional(),
        display_name: z.string().nullish(),
      })
      .optional(),
    items: z.object({ total: z.number() }).optional(),
    public: z.boolean().nullish(),
  })
  .transform((playlist) => ({
    kind: "playlist" as const,
    id: playlist.id,
    uri: `spotify:playlist:${playlist.id}`,
    title: playlist.name,
    owner: playlist.owner?.display_name ?? playlist.owner?.id ?? null,
    totalTracks: playlist.items?.total,
    public: playlist.public ?? null,
  }));
