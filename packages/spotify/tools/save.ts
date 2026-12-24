import { z } from "zod";
import { save } from "../operations/library";
import { listOf, namesOf } from "../operations/names";
import { defineSpotifyTool } from "../spotify-tool";
import { savable } from "./inputs";

export const saveTool = defineSpotifyTool({
  name: "spotify_save",
  description:
    "Like songs, save albums and follow artists on my Spotify. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({ items: savable }),
  action: ({ items }) => `save ${items.join(", ")} on Spotify`,
  preview: async ({ items }, { client }) =>
    `It saves:\n${listOf(await namesOf(client, items))}`,
  run: ({ items }, { client }) => save(client, items),
});
