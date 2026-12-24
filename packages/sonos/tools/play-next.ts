import { z } from "zod";
import { press } from "../operations/transport";
import { defineSonosTool } from "../sonos-tool";
import { optionalRoom } from "./inputs";

export const playNextTool = defineSonosTool({
  name: "sonos_play_next",
  description: "Skip to the next track in a Sonos group. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ room: optionalRoom }),
  action: ({ room = "the only group" }) => `skip to the next track in ${room}`,
  run: ({ room }, client) => press(client, "Next", room),
});
