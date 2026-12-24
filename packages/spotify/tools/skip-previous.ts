import { z } from "zod";
import { skip } from "../operations/control-playback";
import { defineSpotifyTool } from "../spotify-tool";
import { anyDevice, onDevice } from "./inputs";

export const skipPreviousTool = defineSpotifyTool({
  name: "spotify_skip_previous",
  title: "Skip to the previous track",
  description:
    "Go back to the previous track on my Spotify. Needs Premium and confirm: true.",
  effect: "destructive",
  careful: false,
  input: z.strictObject({ device: anyDevice }),
  action: ({ device }) =>
    `go back to the previous track on Spotify${onDevice(device)}`,
  run: ({ device }, { client }) => skip(client, "previous", device),
});
