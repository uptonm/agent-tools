import { z } from "zod";
import { setMute } from "../operations/volume";
import { defineSonosTool } from "../sonos-tool";
import { muteState, room } from "./inputs";

export const setMuteTool = defineSonosTool({
  name: "sonos_set_mute",
  description: "Mute or unmute one Sonos room. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ room, state: muteState }),
  action: ({ room, state }) => `turn mute in ${room} to ${state}`,
  run: ({ room, state }, client) => setMute(client, room, state),
});
