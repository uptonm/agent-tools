import { z } from "zod";
import { removeFromPlaylist } from "../operations/my-playlists";
import {
  countOf,
  describePlaylist,
  listOf,
  namesOf,
} from "../operations/names";
import { defineSpotifyTool } from "../spotify-tool";
import { ref, tracks } from "./inputs";

export const removeFromPlaylistTool = defineSpotifyTool({
  name: "spotify_remove_from_playlist",
  description:
    "Take tracks out of one of my Spotify playlists, every copy of each. Needs confirm: true.",
  effect: "destructive",
  careful: "Takes songs out",
  input: z.strictObject({ playlist: ref("playlist"), tracks }),
  action: ({ playlist, tracks }) =>
    `take ${countOf(tracks)} out of the Spotify playlist ${playlist}`,
  preview: async ({ playlist, tracks }, { client }) => {
    const names = await namesOf(client, tracks);
    return `From: ${await describePlaylist(client, playlist)}\nTakes out every copy of:\n${listOf(names)}`;
  },
  run: ({ playlist, tracks }, { client }) =>
    removeFromPlaylist(client, playlist, tracks),
});
