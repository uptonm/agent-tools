import { z } from "zod";
import { addToPlaylist } from "../operations/my-playlists";
import {
  countOf,
  describePlaylist,
  listOf,
  namesOf,
} from "../operations/names";
import { defineSpotifyTool } from "../spotify-tool";
import { ref, tracks } from "./inputs";

export const addToPlaylistTool = defineSpotifyTool({
  name: "spotify_add_to_playlist",
  description:
    "Add tracks to one of my Spotify playlists. One that's in it already is in it twice then. Needs confirm: true.",
  effect: "write",
  // Others may follow the playlist, or share it.
  careful: "Others may see it",
  input: z.strictObject({
    playlist: ref("playlist"),
    tracks,
    position: z
      .int()
      .min(0)
      .optional()
      .describe("How many tracks come before them. At the end by default."),
  }),
  action: ({ playlist, tracks }) =>
    `add ${countOf(tracks)} to the Spotify playlist ${playlist}`,
  preview: async ({ playlist, tracks }, { client }) => {
    const names = await namesOf(client, tracks);
    return `To: ${await describePlaylist(client, playlist)}\nAdds:\n${listOf(names)}`;
  },
  run: ({ playlist, tracks, position }, { client }) =>
    addToPlaylist(client, playlist, tracks, position),
});
