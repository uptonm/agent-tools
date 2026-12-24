import { z } from "zod";
import { clearQueue } from "../operations/queue";
import { defineSonosTool } from "../sonos-tool";
import { groupRoom } from "./inputs";

export const clearQueueTool = defineSonosTool({
  name: "sonos_clear_queue",
  description:
    "Remove everything from the queue of a Sonos group. It can't be undone. Needs confirm: true.",
  effect: "destructive",
  careful: "Can't be undone",
  input: z.strictObject({ room: groupRoom }),
  action: ({ room }) => `clear the queue in ${room}`,
  run: ({ room }, client) => clearQueue(client, room),
});
