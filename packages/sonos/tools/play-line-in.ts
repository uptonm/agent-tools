import { z } from "zod";
import { playLineIn } from "../operations/play/line-in";
import { defineSonosTool } from "../sonos-tool";
import { room, text } from "./inputs";

export const playLineInTool = defineSonosTool({
  name: "sonos_play_line_in",
  description:
    "Play a Sonos speaker's line-in or TV sound in a room, instead of what is on. The room leaves its group. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({
    room,
    source: text()
      .optional()
      .describe(
        "The exact name of the room whose input to play. The room itself without it.",
      ),
    tv: z
      .boolean()
      .default(false)
      .describe(
        "Play the TV sound of a home theater speaker, not its line-in.",
      ),
  }),
  action: ({ room, source = room, tv }) =>
    `play the ${tv ? "TV sound" : "line-in"} of ${source} in ${room}, instead of what is on`,
  run: (input, client) => playLineIn(client, input),
});
