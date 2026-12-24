import { z } from "zod";
import { listSavedAlbums } from "../operations/library";
import { defineSpotifyTool } from "../spotify-tool";
import { ownPage } from "./inputs";

export const listSavedAlbumsTool = defineSpotifyTool({
  name: "spotify_list_saved_albums",
  description: "List the albums I saved on Spotify, the newest first.",
  effect: "read",
  input: z.strictObject(ownPage),
  run: (page, { client }) => listSavedAlbums(client, page),
});
