import { z } from "zod";
import { REPEATS, setPlayMode } from "../operations/play-mode";
import { defineSonosTool } from "../sonos-tool";
import { hasChanges, onOff, optionalRoom } from "./inputs";

export const setPlayModeTool = defineSonosTool({
  name: "sonos_set_play_mode",
  description:
    "Change repeat, shuffle or crossfade in a Sonos group. Leaves alone what you don't send. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z
    .strictObject({
      room: optionalRoom,
      repeat: z
        .enum(REPEATS)
        .optional()
        .describe("Repeat nothing, the whole queue or one track."),
      shuffle: onOff("Play in random order."),
      crossfade: onOff("Fade tracks into each other."),
    })
    .refine(
      hasChanges,
      "Nothing to change. Send repeat, shuffle or crossfade.",
    ),
  action: ({ room = "the only group" }) => `change the play mode in ${room}`,
  run: ({ room, ...changes }, client) => setPlayMode(client, room, changes),
});
