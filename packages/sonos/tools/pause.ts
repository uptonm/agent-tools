import { z } from "zod";
import { press } from "../operations/transport";
import { defineSonosTool } from "../sonos-tool";
import { optionalRoom } from "./inputs";

export const pauseTool = defineSonosTool({
  name: "sonos_pause",
  title: "Pause",
  description: "Pause a Sonos group. Needs confirm: true.",
  effect: "destructive",
  careful: false,
  input: z.strictObject({ room: optionalRoom }),
  action: ({ room = "the only group" }) => `pause in ${room}`,
  run: ({ room }, client) => press(client, "Pause", room),
});
