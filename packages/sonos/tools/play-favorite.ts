import { z } from "zod";
import { playFavorite } from "../operations/play/favorites";
import { defineSonosTool } from "../sonos-tool";
import { optionalRoom, text } from "./inputs";

export const playFavoriteTool = defineSonosTool({
  name: "sonos_play_favorite",
  description:
    "Play a Sonos favorite in a group, instead of what is on. An album or playlist replaces the queue. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({
    name: text().describe("The favorite's exact name, in any case."),
    room: optionalRoom,
  }),
  action: ({ name, room = "the only group" }) =>
    `play the favorite "${name}" in ${room}, instead of what is on`,
  run: ({ name, room }, client) => playFavorite(client, name, room),
});
