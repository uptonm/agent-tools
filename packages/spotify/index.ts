import type { Connector } from "@agent-tools/internal";
import { connect } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { getAlbumTool } from "./tools/get-album";
import { getArtistTool } from "./tools/get-artist";
import { getPlaylistTool } from "./tools/get-playlist";
import { getTrackTool } from "./tools/get-track";
import { listAlbumTracksTool } from "./tools/list-album-tracks";
import { listArtistAlbumsTool } from "./tools/list-artist-albums";
import { listPlaylistTracksTool } from "./tools/list-playlist-tracks";
import { searchTool } from "./tools/search";

export const spotify: Connector = {
  service: "spotify",
  label: "Spotify",
  about: "songs, albums, artists and playlists",
  cardText: "Songs, albums and playlists.",
  group: "home",
  abilities: {
    look: ["Search songs, albums and artists", "See what's in a playlist"],
    change: [],
  },
  runsOn: "hosted",
  access: "read",
  fields: {},
  connection,
  tools: [
    searchTool,
    getTrackTool,
    getAlbumTool,
    getArtistTool,
    getPlaylistTool,
    listAlbumTracksTool,
    listArtistAlbumsTool,
    listPlaylistTracksTool,
  ],
  status: async (context) => checkStatus(await connect(context)),
};
