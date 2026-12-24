import { z } from "zod";
import { getGroupVolume } from "../operations/volume";
import { defineSonosTool } from "../sonos-tool";
import { optionalRoom } from "./inputs";

export const getGroupVolumeTool = defineSonosTool({
  name: "sonos_get_group_volume",
  description: "Get the volume of a whole Sonos group.",
  effect: "read",
  input: z.strictObject({ room: optionalRoom }),
  run: ({ room }, client) => getGroupVolume(client, room),
});
