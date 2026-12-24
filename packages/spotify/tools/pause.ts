import { z } from "zod";
import { pause } from "../operations/control-playback";
import { defineSpotifyTool } from "../spotify-tool";
import { anyDevice, onDevice } from "./inputs";

export const pauseTool = defineSpotifyTool({
  name: "spotify_pause",
  description: "Pause my Spotify. Needs Premium and confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ device: anyDevice }),
  action: ({ device }) => `pause Spotify${onDevice(device)}`,
  run: ({ device }, { client }) => pause(client, device),
});
