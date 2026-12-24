import { z } from "zod";
import { skip } from "../operations/control-playback";
import { defineSpotifyTool } from "../spotify-tool";
import { anyDevice, onDevice } from "./inputs";

export const skipNextTool = defineSpotifyTool({
  name: "spotify_skip_next",
  title: "Skip to the next track",
  description:
    "Skip to the next track on my Spotify. Needs Premium and confirm: true.",
  effect: "destructive",
  careful: false,
  input: z.strictObject({ device: anyDevice }),
  action: ({ device }) =>
    `skip to the next track on Spotify${onDevice(device)}`,
  run: ({ device }, { client }) => skip(client, "next", device),
});
