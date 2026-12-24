import { z } from "zod";
import { addToQueue } from "../operations/control-playback";
import { namesOf } from "../operations/names";
import { defineSpotifyTool } from "../spotify-tool";
import { anyDevice, onDevice, ref } from "./inputs";

export const addToQueueTool = defineSpotifyTool({
  name: "spotify_add_to_queue",
  description:
    "Add a track to my Spotify queue, to play next. Needs Premium and confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({ track: ref("track"), device: anyDevice }),
  action: ({ track, device }) =>
    `add spotify:track:${track} to the Spotify queue${onDevice(device)}`,
  preview: async ({ track }, { client }) => {
    const [name] = await namesOf(client, [`spotify:track:${track}`]);
    return `It plays next: ${name}`;
  },
  run: ({ track, device }, { client }) =>
    addToQueue(client, `spotify:track:${track}`, device),
});
