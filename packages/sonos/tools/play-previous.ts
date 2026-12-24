import { z } from "zod";
import { press } from "../operations/transport";
import { defineSonosTool } from "../sonos-tool";
import { optionalRoom } from "./inputs";

export const playPreviousTool = defineSonosTool({
  name: "sonos_play_previous",
  title: "Skip to the previous track",
  description:
    "Go back to the previous track in a Sonos group. Needs confirm: true.",
  effect: "destructive",
  careful: false,
  input: z.strictObject({ room: optionalRoom }),
  action: ({ room = "the only group" }) =>
    `go back to the previous track in ${room}`,
  run: ({ room }, client) => press(client, "Previous", room),
});
