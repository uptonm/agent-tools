import type { Connector } from "@agent-tools/internal";
import { connect } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { addToPlaylistTool } from "./tools/add-to-playlist";
import { addToQueueTool } from "./tools/add-to-queue";
import { createPlaylistTool } from "./tools/create-playlist";
import { getAlbumTool } from "./tools/get-album";
import { getArtistTool } from "./tools/get-artist";
import { getPlaybackTool } from "./tools/get-playback";
import { getPlaylistTool } from "./tools/get-playlist";
import { getQueueTool } from "./tools/get-queue";
import { getTrackTool } from "./tools/get-track";
import { listAlbumTracksTool } from "./tools/list-album-tracks";
import { listArtistAlbumsTool } from "./tools/list-artist-albums";
import { listDevicesTool } from "./tools/list-devices";
import { listFollowedArtistsTool } from "./tools/list-followed-artists";
import { listLikedSongsTool } from "./tools/list-liked-songs";
import { listMyPlaylistsTool } from "./tools/list-my-playlists";
import { listPlaylistTracksTool } from "./tools/list-playlist-tracks";
import { listSavedAlbumsTool } from "./tools/list-saved-albums";
import { movePlaybackTool } from "./tools/move-playback";
import { pauseTool } from "./tools/pause";
import { playTool } from "./tools/play";
import { removeFromPlaylistTool } from "./tools/remove-from-playlist";
import { saveTool } from "./tools/save";
import { searchTool } from "./tools/search";
import { setVolumeTool } from "./tools/set-volume";
import { skipNextTool } from "./tools/skip-next";
import { skipPreviousTool } from "./tools/skip-previous";
import { unsaveTool } from "./tools/unsave";
import { updatePlaylistTool } from "./tools/update-playlist";

export const spotify: Connector = {
  service: "spotify",
  label: "Spotify",
  about: "songs, albums, artists, playlists and what's playing",
  cardText: "Music, playlists and playback.",
  group: "home",
  abilities: {
    look: [
      "Search songs, albums and artists",
      "See what's playing, and on which device",
      "See your playlists, songs, albums and artists",
    ],
    change: [
      "Play, pause, skip and set the volume",
      "Make playlists and change them",
      "Like songs and follow artists",
    ],
  },
  runsOn: "hosted",
  access: "allow",
  fields: {},
  connection,
  api: () => import("./api"),
  tools: [
    searchTool,
    getTrackTool,
    getAlbumTool,
    getArtistTool,
    getPlaylistTool,
    listAlbumTracksTool,
    listArtistAlbumsTool,
    listPlaylistTracksTool,
    getPlaybackTool,
    listDevicesTool,
    getQueueTool,
    listMyPlaylistsTool,
    listLikedSongsTool,
    listSavedAlbumsTool,
    listFollowedArtistsTool,
    playTool,
    pauseTool,
    skipNextTool,
    skipPreviousTool,
    setVolumeTool,
    addToQueueTool,
    movePlaybackTool,
    createPlaylistTool,
    updatePlaylistTool,
    addToPlaylistTool,
    removeFromPlaylistTool,
    saveTool,
    unsaveTool,
  ],
  status: async (context) => checkStatus(await connect(context)),
};
