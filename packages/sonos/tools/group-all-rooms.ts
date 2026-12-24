import { z } from "zod";
import { groupAllRooms } from "../operations/groups";
import { defineSonosTool } from "../sonos-tool";
import { text } from "./inputs";

export const groupAllRoomsTool = defineSonosTool({
  name: "sonos_group_all_rooms",
  description:
    "Put every Sonos room in one group, so the whole house plays the same. It stops what the other groups played. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({
    room: text()
      .optional()
      .describe(
        "The exact name of the room whose music everyone hears. Can be left out unless several groups are playing.",
      ),
  }),
  action: () => "put every room in one group",
  run: ({ room }, client) => groupAllRooms(client, room),
});
