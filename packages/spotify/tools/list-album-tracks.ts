import { z } from "zod";
import { listAlbumTracks } from "../operations/list-album-tracks";
import { defineSpotifyTool } from "../spotify-tool";
import { page, ref } from "./inputs";

export const listAlbumTracksTool = defineSpotifyTool({
  name: "spotify_list_album_tracks",
  description:
    "List a Spotify album's tracks in order, each with its playable URI.",
  effect: "read",
  input: z.strictObject({ album: ref("album"), ...page }),
  run: ({ album, ...rest }, { client }) => listAlbumTracks(client, album, rest),
});
