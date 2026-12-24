import { z } from "zod";
import { listLikedSongs } from "../operations/library";
import { defineSpotifyTool } from "../spotify-tool";
import { ownPage } from "./inputs";

export const listLikedSongsTool = defineSpotifyTool({
  name: "spotify_list_liked_songs",
  description: "List my Liked Songs on Spotify, the newest first.",
  effect: "read",
  input: z.strictObject(ownPage),
  run: (page, { client }) => listLikedSongs(client, page),
});
