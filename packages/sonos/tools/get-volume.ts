import { z } from "zod";
import { getVolume } from "../operations/volume";
import { defineSonosTool } from "../sonos-tool";
import { room } from "./inputs";

export const getVolumeTool = defineSonosTool({
  name: "sonos_get_volume",
  description: "Get the volume of one Sonos room, and whether it is muted.",
  effect: "read",
  input: z.strictObject({ room }),
  run: ({ room }, client) => getVolume(client, room),
});
