import { z } from "zod";
import { setGroupVolume } from "../operations/volume";
import { defineSonosTool } from "../sonos-tool";
import { groupRoom, level } from "./inputs";

export const setGroupVolumeTool = defineSonosTool({
  name: "sonos_set_group_volume",
  description:
    "Set the volume of a whole Sonos group. Louder rooms stay louder than the others. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ room: groupRoom, level }),
  action: ({ room, level }) =>
    `set the volume of the group of ${room} to ${level}`,
  run: ({ room, level }, client) => setGroupVolume(client, room, level),
});
