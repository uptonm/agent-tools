import { z } from "zod";
import { parseTime } from "../operations/time";
import { seek } from "../operations/transport";
import { defineSonosTool } from "../sonos-tool";
import { groupRoom, text } from "./inputs";

export const seekTool = defineSonosTool({
  name: "sonos_seek",
  title: "Jump in a track",
  description:
    "Jump to a place in the track a Sonos group is playing. Needs confirm: true.",
  effect: "destructive",
  careful: false,
  input: z.strictObject({
    room: groupRoom,
    position: text()
      .refine(
        (position) => parseTime(position) !== undefined,
        "Must look like 90, 1:30 or 1:02:03.",
      )
      .describe("Where to go: seconds such as 90, or 1:30, or 1:02:03."),
  }),
  action: ({ room, position }) => `jump to ${position} in ${room}`,
  run: ({ room, position }, client) =>
    seek(client, room, parseTime(position) ?? 0),
});
