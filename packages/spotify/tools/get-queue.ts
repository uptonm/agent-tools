import { z } from "zod";
import { getQueue } from "../operations/playback";
import { defineSpotifyTool } from "../spotify-tool";

export const getQueueTool = defineSpotifyTool({
  name: "spotify_get_queue",
  description:
    "See what's playing on my Spotify and what comes next. Spotify only names the next few.",
  effect: "read",
  input: z.strictObject({}),
  run: (_, { client }) => getQueue(client),
});
