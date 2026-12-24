import { z } from "zod";
import { listArtistAlbums } from "../operations/list-artist-albums";
import { defineSpotifyTool } from "../spotify-tool";
import { page, ref } from "./inputs";

export const listArtistAlbumsTool = defineSpotifyTool({
  name: "spotify_list_artist_albums",
  description: "List a Spotify artist's albums and singles.",
  effect: "read",
  input: z.strictObject({ artist: ref("artist"), ...page }),
  run: ({ artist, ...rest }, { client }) =>
    listArtistAlbums(client, artist, rest),
});
