import { z } from "zod";
import { setVolume } from "../operations/volume";
import { defineSonosTool } from "../sonos-tool";
import { level, room } from "./inputs";

export const setVolumeTool = defineSonosTool({
  name: "sonos_set_volume",
  description: "Set the volume of one Sonos room. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ room, level }),
  action: ({ room, level }) => `set the volume in ${room} to ${level}`,
  run: ({ room, level }, client) => setVolume(client, room, level),
});
