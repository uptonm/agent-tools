import type { Part } from "@agent-tools/internal";
import { addToQueueTool } from "./tools/add-to-queue";
import { browseLibraryTool } from "./tools/browse-library";
import { clearQueueTool } from "./tools/clear-queue";
import { disableAlarmTool } from "./tools/disable-alarm";
import { enableAlarmTool } from "./tools/enable-alarm";
import { getAlarmTool } from "./tools/get-alarm";
import { getEqTool } from "./tools/get-eq";
import { getGroupTool } from "./tools/get-group";
import { getGroupVolumeTool } from "./tools/get-group-volume";
import { getNowPlayingTool } from "./tools/get-now-playing";
import { getPlayModeTool } from "./tools/get-play-mode";
import { getPlayerTool } from "./tools/get-player";
import { getPlaylistTool } from "./tools/get-playlist";
import { getSleepTimerTool } from "./tools/get-sleep-timer";
import { getVolumeTool } from "./tools/get-volume";
import { groupAllRoomsTool } from "./tools/group-all-rooms";
import { joinGroupTool } from "./tools/join-group";
import { leaveGroupTool } from "./tools/leave-group";
import { listAlarmsTool } from "./tools/list-alarms";
import { listFavoritesTool } from "./tools/list-favorites";
import { listGroupsTool } from "./tools/list-groups";
import { listMusicServicesTool } from "./tools/list-music-services";
import { listPlayersTool } from "./tools/list-players";
import { listPlaylistsTool } from "./tools/list-playlists";
import { listQueueTool } from "./tools/list-queue";
import { listSpotifyAccountsTool } from "./tools/list-spotify-accounts";
import { notifyTool } from "./tools/notify";
import { pauseTool } from "./tools/pause";
import { playTool } from "./tools/play";
import { playFavoriteTool } from "./tools/play-favorite";
import { playLineInTool } from "./tools/play-line-in";
import { playNextTool } from "./tools/play-next";
import { playPlaylistTool } from "./tools/play-playlist";
import { playPreviousTool } from "./tools/play-previous";
import { playUriTool } from "./tools/play-uri";
import { removeFromQueueTool } from "./tools/remove-from-queue";
import { saveQueueTool } from "./tools/save-queue";
import { searchLibraryTool } from "./tools/search-library";
import { seekTool } from "./tools/seek";
import { setEqTool } from "./tools/set-eq";
import { setGroupMuteTool } from "./tools/set-group-mute";
import { setGroupVolumeTool } from "./tools/set-group-volume";
import { setMuteTool } from "./tools/set-mute";
import { setPlayModeTool } from "./tools/set-play-mode";
import { setSleepTimerTool } from "./tools/set-sleep-timer";
import { setVolumeTool } from "./tools/set-volume";
import { ungroupAllRoomsTool } from "./tools/ungroup-all-rooms";

export const parts: readonly [Part, ...Part[]] = [
  {
    id: "sonos/speakers",
    label: "Speakers",
    startsWith: "allow",
    tools: [
      listPlayersTool,
      getPlayerTool,
      listGroupsTool,
      getGroupTool,
      joinGroupTool,
      leaveGroupTool,
      groupAllRoomsTool,
      ungroupAllRoomsTool,
      getNowPlayingTool,
      playTool,
      pauseTool,
      playNextTool,
      playPreviousTool,
      seekTool,
      getVolumeTool,
      setVolumeTool,
      setMuteTool,
      getGroupVolumeTool,
      setGroupVolumeTool,
      setGroupMuteTool,
      listQueueTool,
      clearQueueTool,
      removeFromQueueTool,
      saveQueueTool,
      listFavoritesTool,
      playFavoriteTool,
      listPlaylistsTool,
      getPlaylistTool,
      playPlaylistTool,
      playLineInTool,
      getPlayModeTool,
      setPlayModeTool,
      getSleepTimerTool,
      setSleepTimerTool,
      getEqTool,
      setEqTool,
      browseLibraryTool,
      searchLibraryTool,
      listMusicServicesTool,
      listSpotifyAccountsTool,
      listAlarmsTool,
      getAlarmTool,
      enableAlarmTool,
      disableAlarmTool,
    ],
  },
  {
    // The speaker opens any link from inside the home network, and some
    // switches there act on just that.
    id: "sonos/links",
    label: "Links and sounds",
    startsWith: "ask",
    tools: [playUriTool, addToQueueTool, notifyTool],
  },
];
