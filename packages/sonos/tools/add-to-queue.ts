import { z } from "zod";
import { addToQueue } from "../operations/queue";
import { defineSonosTool } from "../sonos-tool";
import { groupRoom, spotifyAccount, uri } from "./inputs";

export const addToQueueTool = defineSonosTool({
  name: "sonos_add_to_queue",
  description:
    "Add something to the queue of a Sonos group, at the end or after the current track. Needs confirm: true.",
  effect: "destructive",
  careful: "Plays any link",
  input: z.strictObject({
    room: groupRoom,
    uri,
    next: z
      .boolean()
      .default(false)
      .describe("Add it right after the current track instead of at the end."),
    play: z
      .boolean()
      .default(false)
      .describe("Start playing it now. The rest of the queue stays."),
    spotifyAccount,
  }),
  action: ({ room, uri }) => `add ${uri} to the queue in ${room}`,
  run: ({ room, ...track }, client) => addToQueue(client, room, track),
});
