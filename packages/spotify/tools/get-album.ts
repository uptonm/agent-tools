import { z } from "zod";
import { getAlbum } from "../operations/get-item";
import { defineSpotifyTool } from "../spotify-tool";
import { ref } from "./inputs";

export const getAlbumTool = defineSpotifyTool({
  name: "spotify_get_album",
  description:
    "Get one Spotify album: title, artist, release date and how many tracks it has.",
  effect: "read",
  input: z.strictObject({ album: ref("album") }),
  run: ({ album }, { client }) => getAlbum(client, album),
});
