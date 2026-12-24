import { fileInput } from "@agent-tools/internal";
import { z } from "zod";
import { notify } from "../operations/notify/notify";
import { defineSonosTool } from "../sonos-tool";
import { level, room } from "./inputs";

export const notifyTool = defineSonosTool({
  name: "sonos_notify",
  title: "Play a sound over the music",
  description:
    "Play a sound out loud in one Sonos room, then go back to what was on. Send a file or a url. Rooms that follow this one hear it too. Needs confirm: true.",
  effect: "destructive",
  careful: "Plays any link",
  input: z
    .strictObject({
      room,
      file: fileInput()
        .optional()
        .describe("An MP3, M4A, AAC, WAV, AIFF, FLAC or Ogg sound."),
      url: z
        .url({ protocol: /^https?$/ })
        .optional()
        .describe("A direct link to a sound the speaker can reach."),
      volume: level
        .optional()
        .describe("How loud, from 0 to 100. The old volume comes back after."),
      seconds: z
        .int()
        .min(1)
        // Finding the speakers and restoring them has to fit in 40 seconds too.
        .max(25)
        .default(20)
        .describe("When to stop it, if it isn't over by then."),
    })
    .refine(
      ({ file, url }) => (file === undefined) !== (url === undefined),
      "Send either a file or a url.",
    ),
  privateInputs: ["file"],
  action: ({ room }) => `play a sound out loud in ${room}`,
  run: ({ room, file, ...rest }, client) =>
    notify(client, room, {
      ...rest,
      file: file === undefined ? undefined : Buffer.from(file, "base64"),
    }),
});
