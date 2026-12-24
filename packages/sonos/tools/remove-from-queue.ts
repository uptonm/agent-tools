import { z } from "zod";
import { removeFromQueue } from "../operations/queue";
import { defineSonosTool } from "../sonos-tool";
import { groupRoom } from "./inputs";

export const removeFromQueueTool = defineSonosTool({
  name: "sonos_remove_from_queue",
  description:
    "Remove one track from the queue of a Sonos group. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({
    room: groupRoom,
    position: z
      .int()
      .min(1)
      .describe("The track's position in sonos_list_queue. The first is 1."),
  }),
  action: ({ room, position }) =>
    `remove track ${position} from the queue in ${room}`,
  run: ({ room, position }, client) => removeFromQueue(client, room, position),
});
