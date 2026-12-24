import { z } from "zod";
import { areSaved, unsave } from "../operations/library";
import { listOf, namesOf } from "../operations/names";
import { defineSpotifyTool } from "../spotify-tool";
import { savable } from "./inputs";

export const unsaveTool = defineSpotifyTool({
  name: "spotify_unsave",
  title: "Remove from my library",
  description:
    "Take songs out of my Liked Songs, take albums out of my library, and unfollow artists on Spotify. Needs confirm: true.",
  effect: "destructive",
  careful: "Takes songs out",
  input: z.strictObject({ items: savable }),
  action: ({ items }) => `unsave ${items.join(", ")} on Spotify`,
  async preview({ items }, { client }) {
    const [names, saved] = await Promise.all([
      namesOf(client, items),
      areSaved(client, items),
    ]);
    const marked = names.map((name, index) =>
      saved[index] ? name : `${name} (not saved now)`,
    );
    return `It's no longer saved:\n${listOf(marked)}`;
  },
  run: ({ items }, { client }) => unsave(client, items),
});
