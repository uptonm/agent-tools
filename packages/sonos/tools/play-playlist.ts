import { z } from "zod";
import { playPlaylist } from "../operations/play/playlists";
import { defineSonosTool } from "../sonos-tool";
import { optionalRoom, text } from "./inputs";

export const playPlaylistTool = defineSonosTool({
  name: "sonos_play_playlist",
  description:
    "Play a Sonos playlist in a group. It replaces the queue. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({
    name: text().describe("The playlist's exact name, in any case."),
    room: optionalRoom,
  }),
  action: ({ name, room = "the only group" }) =>
    `replace the queue in ${room} with the playlist "${name}"`,
  run: ({ name, room }, client) => playPlaylist(client, name, room),
});
