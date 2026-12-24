import { z } from "zod";
import { getPlaylist } from "../operations/get-item";
import { defineSpotifyTool } from "../spotify-tool";
import { ref } from "./inputs";

export const getPlaylistTool = defineSpotifyTool({
  name: "spotify_get_playlist",
  description:
    "Get one Spotify playlist: title, owner and how many tracks it has. Spotify hides its own editorial playlists from apps.",
  effect: "read",
  input: z.strictObject({ playlist: ref("playlist") }),
  run: ({ playlist }, { client }) => getPlaylist(client, playlist),
});
