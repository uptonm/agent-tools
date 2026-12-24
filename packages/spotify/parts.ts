import type { Part } from "@agent-tools/internal";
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
import { listLikedSongsTool } from "./tools/list-liked-songs";
import { listMyPlaylistsTool } from "./tools/list-my-playlists";
import { listPlaylistTracksTool } from "./tools/list-playlist-tracks";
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

export const parts: readonly [Part, ...Part[]] = [
  {
    // The service's own name, because agents had a level for it before there were parts.
    id: "spotify",
    label: "Spotify: look",
    startsWith: "read",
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
    ],
  },
  {
    id: "spotify/control",
    label: "Spotify: play and change",
    startsWith: "ask",
    tools: [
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
  },
];
