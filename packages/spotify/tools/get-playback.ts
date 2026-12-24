import { z } from "zod";
import { getPlayback } from "../operations/playback";
import { defineSpotifyTool } from "../spotify-tool";

export const getPlaybackTool = defineSpotifyTool({
  name: "spotify_get_playback",
  description:
    "See what's playing on my Spotify, on which device and how loud. isPlaying is false when it's paused, and item is null when nothing was played for a while.",
  effect: "read",
  input: z.strictObject({}),
  run: (_, { client }) => getPlayback(client),
});
