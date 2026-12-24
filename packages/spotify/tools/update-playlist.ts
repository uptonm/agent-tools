import { z } from "zod";
import { updatePlaylist } from "../operations/my-playlists";
import { describePlaylist } from "../operations/names";
import { defineSpotifyTool } from "../spotify-tool";
import { playlistDescription, playlistName, ref } from "./inputs";

export const updatePlaylistTool = defineSpotifyTool({
  name: "spotify_update_playlist",
  description:
    "Change the name or the description of one of my Spotify playlists. Needs confirm: true.",
  effect: "destructive",
  careful: "Others may see it",
  input: z
    .strictObject({
      playlist: ref("playlist"),
      name: playlistName.optional(),
      description: playlistDescription.optional(),
    })
    .refine(
      ({ name, description }) => name ?? description,
      "Nothing to change. Send a name or a description.",
    ),
  action: ({ playlist }) => `change the Spotify playlist ${playlist}`,
  preview: async ({ playlist, name, description }, { client }) =>
    [
      `Playlist: ${await describePlaylist(client, playlist)}`,
      name && `New name: ${name}`,
      description && `New description: ${description}`,
    ]
      .filter(Boolean)
      .join("\n"),
  run: ({ playlist, ...details }, { client }) =>
    updatePlaylist(client, playlist, details),
});
