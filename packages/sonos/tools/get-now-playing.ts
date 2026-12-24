import { z } from "zod";
import { getNowPlaying } from "../operations/transport";
import { defineSonosTool } from "../sonos-tool";
import { text } from "./inputs";

export const getNowPlayingTool = defineSonosTool({
  name: "sonos_get_now_playing",
  description:
    "See what is playing on Sonos, in one room's group or in every group.",
  effect: "read",
  input: z.strictObject({
    room: text()
      .optional()
      .describe("The exact name of a room. Without it, every group."),
  }),
  run: ({ room }, client) => getNowPlaying(client, room),
});
