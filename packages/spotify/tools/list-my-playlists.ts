import { z } from "zod";
import { listMyPlaylists } from "../operations/my-playlists";
import { defineSpotifyTool } from "../spotify-tool";
import { ownPage } from "./inputs";

export const listMyPlaylistsTool = defineSpotifyTool({
  name: "spotify_list_my_playlists",
  description:
    "List my Spotify playlists: those I made, and those of others that I follow. Only my own can be changed.",
  effect: "read",
  input: z.strictObject(ownPage),
  run: (page, { client }) => listMyPlaylists(client, page),
});
