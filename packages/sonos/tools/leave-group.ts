import { z } from "zod";
import { leaveGroup } from "../operations/groups";
import { defineSonosTool } from "../sonos-tool";
import { room } from "./inputs";

export const leaveGroupTool = defineSonosTool({
  name: "sonos_leave_group",
  description:
    "Take a Sonos room out of its group. The others play on. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ room }),
  action: ({ room }) => `take ${room} out of its group`,
  run: ({ room }, client) => leaveGroup(client, room),
});
