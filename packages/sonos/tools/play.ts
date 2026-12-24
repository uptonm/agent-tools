import { z } from "zod";
import { press } from "../operations/transport";
import { defineSonosTool } from "../sonos-tool";
import { optionalRoom } from "./inputs";

export const playTool = defineSonosTool({
  name: "sonos_play",
  title: "Resume playing",
  description: "Resume playing in a Sonos group. Needs confirm: true.",
  effect: "destructive",
  careful: false,
  input: z.strictObject({ room: optionalRoom }),
  action: ({ room = "the only group" }) => `resume playing in ${room}`,
  run: ({ room }, client) => press(client, "Play", room),
});
