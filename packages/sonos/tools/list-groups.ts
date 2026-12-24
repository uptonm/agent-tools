import { z } from "zod";
import { listGroups } from "../operations/groups";
import { defineSonosTool } from "../sonos-tool";

export const listGroupsTool = defineSonosTool({
  name: "sonos_list_groups",
  description:
    "List the Sonos groups. Rooms in a group play the same, led by their coordinator.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, client) => listGroups(client),
});
