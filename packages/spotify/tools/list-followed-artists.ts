import { z } from "zod";
import { listFollowedArtists } from "../operations/library";
import { defineSpotifyTool } from "../spotify-tool";
import { ownPage } from "./inputs";

export const listFollowedArtistsTool = defineSpotifyTool({
  name: "spotify_list_followed_artists",
  description: "List the artists I follow on Spotify.",
  effect: "read",
  input: z.strictObject({
    limit: ownPage.limit,
    after: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{22}$/, "Must be next, from the page before.")
      .optional()
      .describe("next from the page before."),
  }),
  run: (page, { client }) => listFollowedArtists(client, page),
});
