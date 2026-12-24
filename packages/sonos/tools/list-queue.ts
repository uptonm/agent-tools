import { z } from "zod";
import { listQueue } from "../operations/queue";
import { defineSonosTool } from "../sonos-tool";
import { groupRoom, paging } from "./inputs";

export const listQueueTool = defineSonosTool({
  name: "sonos_list_queue",
  description: "List the queue of a Sonos group.",
  effect: "read",
  input: z.strictObject({ room: groupRoom, ...paging }),
  run: ({ room, ...page }, client) => listQueue(client, room, page),
});
