import { z } from "zod";
import { SEARCH_TYPES, search } from "../operations/search";
import { defineSpotifyTool } from "../spotify-tool";
import { market } from "./inputs";

const typeSchema = z
  .string()
  .default(SEARCH_TYPES.join(","))
  .transform((list) =>
    list
      .toLowerCase()
      .split(",")
      .map((type) => type.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.enum(SEARCH_TYPES)).min(1))
  .describe(
    `What to look for: any of ${SEARCH_TYPES.join(", ")}, with commas.`,
  );

export const searchTool = defineSpotifyTool({
  name: "spotify_search",
  description:
    "Search Spotify for tracks, albums, artists and playlists. Every match's uri is a playable track where there is one: for an album or playlist its first track, for an artist a well-matching one, named in trackTitle. id is always the match's own.",
  effect: "read",
  input: z.strictObject({
    query: z.string().trim().min(1).max(250).describe("What to search for."),
    type: typeSchema,
    limit: z
      .int()
      .min(1)
      .max(20)
      .default(5)
      .describe("How many of each type to return at most."),
    market,
  }),
  run: ({ type, ...input }, { client }) =>
    search(client, { ...input, types: type }),
});
