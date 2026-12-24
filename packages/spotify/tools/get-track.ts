import { z } from "zod";
import { getTrack } from "../operations/get-item";
import { defineSpotifyTool } from "../spotify-tool";
import { ref } from "./inputs";

export const getTrackTool = defineSpotifyTool({
  name: "spotify_get_track",
  description:
    "Get one Spotify track: title, artist, album, length, and its playable URI.",
  effect: "read",
  input: z.strictObject({ track: ref("track") }),
  run: ({ track }, { client }) => getTrack(client, track),
});
