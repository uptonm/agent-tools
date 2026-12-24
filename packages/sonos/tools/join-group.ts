import { z } from "zod";
import { joinGroup } from "../operations/groups";
import { defineSonosTool } from "../sonos-tool";
import { room, text } from "./inputs";

export const joinGroupTool = defineSonosTool({
  name: "sonos_join_group",
  description:
    "Move a Sonos room into another room's group, to play the same. It stops what the room played. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({
    room,
    target: text().describe("The exact name of any room in the group to join."),
  }),
  action: ({ room, target }) => `move ${room} into the group of ${target}`,
  run: ({ room, target }, client) => joinGroup(client, room, target),
});
