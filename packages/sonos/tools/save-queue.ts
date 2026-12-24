import { z } from "zod";
import { saveQueue } from "../operations/queue";
import { defineSonosTool } from "../sonos-tool";
import { groupRoom, text } from "./inputs";

export const saveQueueTool = defineSonosTool({
  name: "sonos_save_queue",
  description:
    "Save the queue of a Sonos group as a new Sonos playlist. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    room: groupRoom,
    name: text().describe("What to call the playlist."),
  }),
  action: ({ room, name }) => `save the queue in ${room} as playlist "${name}"`,
  run: ({ room, name }, client) => saveQueue(client, room, name),
});
