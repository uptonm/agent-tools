import { z } from "zod";
import { movePlayback } from "../operations/control-playback";
import { defineSpotifyTool } from "../spotify-tool";
import { device } from "./inputs";

export const movePlaybackTool = defineSpotifyTool({
  name: "spotify_move_playback",
  description:
    "Move what's playing on my Spotify to another device. Needs Premium and confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ device }),
  action: ({ device }) => `move Spotify to ${device}`,
  run: ({ device }, { client }) => movePlayback(client, device),
});
