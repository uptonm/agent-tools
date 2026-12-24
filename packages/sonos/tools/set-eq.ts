import { z } from "zod";
import { setEq } from "../operations/eq";
import { defineSonosTool } from "../sonos-tool";
import { hasChanges, onOff, room } from "./inputs";

const tone = (what: string) =>
  z.int().min(-10).max(10).optional().describe(`${what}, from -10 to 10.`);

export const setEqTool = defineSonosTool({
  name: "sonos_set_eq",
  description:
    "Change the sound settings of one Sonos room. Leaves alone what you don't send. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z
    .strictObject({
      room,
      bass: tone("Bass"),
      treble: tone("Treble"),
      loudness: onOff("More bass and treble when the volume is low."),
      balance: z
        .int()
        .min(-100)
        .max(100)
        .optional()
        .describe("From -100, only left, to 100, only right. 0 is the middle."),
      nightMode: onOff("Softer loud sounds. Home theater speakers only."),
      speech: onOff("Clearer speech. Home theater speakers only."),
    })
    .refine(
      hasChanges,
      "Nothing to change. Send bass, treble, loudness, balance, nightMode or speech.",
    ),
  action: ({ room }) => `change the sound settings in ${room}`,
  run: ({ room, ...changes }, client) => setEq(client, room, changes),
});
