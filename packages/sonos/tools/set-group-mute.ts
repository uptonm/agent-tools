import { z } from "zod";
import { setGroupMute } from "../operations/volume";
import { defineSonosTool } from "../sonos-tool";
import { groupRoom, muteState } from "./inputs";

export const setGroupMuteTool = defineSonosTool({
  name: "sonos_set_group_mute",
  description: "Mute or unmute a whole Sonos group. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ room: groupRoom, state: muteState }),
  action: ({ room, state }) => `turn mute in the group of ${room} to ${state}`,
  run: ({ room, state }, client) => setGroupMute(client, room, state),
});
