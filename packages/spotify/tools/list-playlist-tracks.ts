import { z } from "zod";
import { listPlaylistTracks } from "../operations/list-playlist-tracks";
import { defineSpotifyTool } from "../spotify-tool";
import { page, ref } from "./inputs";

export const listPlaylistTracksTool = defineSpotifyTool({
  name: "spotify_list_playlist_tracks",
  description:
    "List a Spotify playlist's tracks in order, each with its playable URI. Leaves out podcast episodes and local files. Spotify may refuse this for playlists it doesn't show to apps.",
  effect: "read",
  input: z.strictObject({ playlist: ref("playlist"), ...page }),
  run: ({ playlist, ...rest }, { client }) =>
    listPlaylistTracks(client, playlist, rest),
});
