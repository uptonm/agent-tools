import { z } from "zod";
import { play } from "../operations/control-playback";
import { listOf, namesOf } from "../operations/names";
import { defineSpotifyTool } from "../spotify-tool";
import { anyDevice, onDevice, toPlay } from "./inputs";

export const playTool = defineSpotifyTool({
  name: "spotify_play",
  title: "Play music",
  description:
    "Play tracks, an album, an artist or a playlist on my Spotify, instead of what's on. Without items, it goes on with what was paused. Needs Premium and confirm: true.",
  effect: "destructive",
  careful: false,
  input: z.strictObject({ items: toPlay.optional(), device: anyDevice }),
  action: ({ items = [], device }) =>
    `${items.length > 0 ? `play ${items.join(", ")}` : "go on playing"} on Spotify${onDevice(device)}`,
  preview: async ({ items = [] }, { client }) =>
    items.length > 0
      ? `It plays:\n${listOf(await namesOf(client, items))}`
      : "It goes on with what was paused.",
  run: ({ items = [], device }, { client }) => play(client, items, device),
});
