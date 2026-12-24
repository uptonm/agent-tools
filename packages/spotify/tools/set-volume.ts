import { z } from "zod";
import { setVolume } from "../operations/control-playback";
import { defineSpotifyTool } from "../spotify-tool";
import { anyDevice, onDevice } from "./inputs";

export const setVolumeTool = defineSpotifyTool({
  name: "spotify_set_volume",
  description:
    "Set how loud my Spotify plays. Some devices don't allow it. Needs Premium and confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({
    percent: z.int().min(0).max(100).describe("From 0 to 100."),
    device: anyDevice,
  }),
  action: ({ percent, device }) =>
    `set the volume of Spotify${onDevice(device)} to ${percent}%`,
  run: ({ percent, device }, { client }) => setVolume(client, percent, device),
});
