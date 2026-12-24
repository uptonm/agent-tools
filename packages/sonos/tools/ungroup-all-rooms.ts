import { z } from "zod";
import { ungroupAllRooms } from "../operations/groups";
import { defineSonosTool } from "../sonos-tool";

export const ungroupAllRoomsTool = defineSonosTool({
  name: "sonos_ungroup_all_rooms",
  description:
    "Split every Sonos group into single rooms. Each group's coordinator plays on by itself. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({}),
  action: () => "split every group into single rooms",
  run: (_input, client) => ungroupAllRooms(client),
});
