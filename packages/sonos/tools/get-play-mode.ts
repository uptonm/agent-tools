import { z } from "zod";
import { getPlayMode } from "../operations/play-mode";
import { defineSonosTool } from "../sonos-tool";
import { optionalRoom } from "./inputs";

export const getPlayModeTool = defineSonosTool({
  name: "sonos_get_play_mode",
  description:
    "See whether a Sonos group repeats, shuffles and fades between tracks.",
  effect: "read",
  input: z.strictObject({ room: optionalRoom }),
  run: ({ room }, client) => getPlayMode(client, room),
});
