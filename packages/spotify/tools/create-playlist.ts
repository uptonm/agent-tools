import { z } from "zod";
import { createPlaylist } from "../operations/my-playlists";
import { listOf, namesOf } from "../operations/names";
import { defineSpotifyTool } from "../spotify-tool";
import { playlistDescription, playlistName, tracks } from "./inputs";

export const createPlaylistTool = defineSpotifyTool({
  name: "spotify_create_playlist",
  description:
    "Make a playlist on my Spotify, empty or with its first tracks. It's private, so it isn't on my profile. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    name: playlistName,
    description: playlistDescription.optional(),
    tracks: tracks.optional(),
  }),
  action: ({ name }) => `make the private playlist ${name} on Spotify`,
  async preview({ tracks = [] }, { client }) {
    const names = await namesOf(client, tracks);
    return names.length > 0 ? `With:\n${listOf(names)}` : "It's empty.";
  },
  run: (playlist, { client }) => createPlaylist(client, playlist),
});
