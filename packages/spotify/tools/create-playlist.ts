import { z } from "zod";
import { createPlaylist } from "../operations/my-playlists";
import { defineSpotifyTool } from "../spotify-tool";
import { playlistDescription, playlistName } from "./inputs";

export const createPlaylistTool = defineSpotifyTool({
  name: "spotify_create_playlist",
  description:
    "Make an empty playlist on my Spotify. It's private, so it isn't on my profile. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    name: playlistName,
    description: playlistDescription.optional(),
  }),
  action: ({ name }) => `make the private playlist ${name} on Spotify`,
  run: (details, { client }) => createPlaylist(client, details),
});
