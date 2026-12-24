import { z } from "zod";
import { getArtist } from "../operations/get-item";
import { defineSpotifyTool } from "../spotify-tool";
import { ref } from "./inputs";

export const getArtistTool = defineSpotifyTool({
  name: "spotify_get_artist",
  description:
    "Get one Spotify artist: name and URI. Spotify only adds genres, popularity and followers for Business apps.",
  effect: "read",
  input: z.strictObject({ artist: ref("artist") }),
  run: ({ artist }, { client }) => getArtist(client, artist),
});
