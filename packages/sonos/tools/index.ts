import type { Tool } from "@agent-tools/internal";
import { addToQueueTool } from "./add-to-queue";
import { browseLibraryTool } from "./browse-library";
import { clearQueueTool } from "./clear-queue";
import { createAlarmTool } from "./create-alarm";
import { deleteAlarmTool } from "./delete-alarm";
import { disableAlarmTool } from "./disable-alarm";
import { enableAlarmTool } from "./enable-alarm";
import { getAlarmTool } from "./get-alarm";
import { getEqTool } from "./get-eq";
import { getGroupTool } from "./get-group";
import { getGroupVolumeTool } from "./get-group-volume";
import { getNowPlayingTool } from "./get-now-playing";
import { getPlayModeTool } from "./get-play-mode";
import { getPlayerTool } from "./get-player";
import { getPlaylistTool } from "./get-playlist";
import { getSleepTimerTool } from "./get-sleep-timer";
import { getVolumeTool } from "./get-volume";
import { groupAllRoomsTool } from "./group-all-rooms";
import { joinGroupTool } from "./join-group";
import { leaveGroupTool } from "./leave-group";
import { listAlarmsTool } from "./list-alarms";
import { listFavoritesTool } from "./list-favorites";
import { listGroupsTool } from "./list-groups";
import { listMusicServicesTool } from "./list-music-services";
import { listPlayersTool } from "./list-players";
import { listPlaylistsTool } from "./list-playlists";
import { listQueueTool } from "./list-queue";
import { listSpotifyAccountsTool } from "./list-spotify-accounts";
import { notifyTool } from "./notify";
import { pauseTool } from "./pause";
import { playTool } from "./play";
import { playFavoriteTool } from "./play-favorite";
import { playLineInTool } from "./play-line-in";
import { playNextTool } from "./play-next";
import { playPlaylistTool } from "./play-playlist";
import { playPreviousTool } from "./play-previous";
import { playUriTool } from "./play-uri";
import { removeFromQueueTool } from "./remove-from-queue";
import { saveQueueTool } from "./save-queue";
import { searchLibraryTool } from "./search-library";
import { seekTool } from "./seek";
import { setEqTool } from "./set-eq";
import { setGroupMuteTool } from "./set-group-mute";
import { setGroupVolumeTool } from "./set-group-volume";
import { setMuteTool } from "./set-mute";
import { setPlayModeTool } from "./set-play-mode";
import { setSleepTimerTool } from "./set-sleep-timer";
import { setVolumeTool } from "./set-volume";
import { ungroupAllRoomsTool } from "./ungroup-all-rooms";
import { updateAlarmTool } from "./update-alarm";

export const tools: readonly Tool[] = [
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
  createAlarmTool,
  updateAlarmTool,
  enableAlarmTool,
  disableAlarmTool,
  deleteAlarmTool,
  playUriTool,
  addToQueueTool,
  notifyTool,
];
