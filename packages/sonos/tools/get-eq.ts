import { z } from "zod";
import { getEq } from "../operations/eq";
import { defineSonosTool } from "../sonos-tool";
import { room } from "./inputs";

export const getEqTool = defineSonosTool({
  name: "sonos_get_eq",
  description:
    "Get the sound settings of one Sonos room: bass, treble, loudness, balance, and night mode and clearer speech on home theater speakers. Null for what the speaker doesn't have.",
  effect: "read",
  input: z.strictObject({ room }),
  run: ({ room }, client) => getEq(client, room),
});
