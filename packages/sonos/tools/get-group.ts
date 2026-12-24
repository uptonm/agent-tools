import { z } from "zod";
import { getGroup } from "../operations/groups";
import { defineSonosTool } from "../sonos-tool";
import { groupRoom } from "./inputs";

export const getGroupTool = defineSonosTool({
  name: "sonos_get_group",
  description:
    "Get the Sonos group a room is in: its coordinator, whether it plays, and the volume of each room.",
  effect: "read",
  input: z.strictObject({ room: groupRoom }),
  run: ({ room }, client) => getGroup(client, room),
});
