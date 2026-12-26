import { defineTool, type Tool } from "@agent-tools/internal";
import { z } from "zod";
import { synthesize } from "./synthesize";

const synthesizeSpeechTool = defineTool({
  name: "tts_synthesize_speech",
  description:
    "Turn text into an MP3 of a voice saying it, up to about four minutes long. Only makes the file: a Sonos tool can play it.",
  effect: "read",
  returnsFile: true,
  input: z.strictObject({
    text: z.string().trim().min(1).describe("What to say."),
    voice: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "The voice. `say -v '?'` lists them on macOS, where an unknown one becomes the default. `espeak-ng --voices` does on Linux.",
      ),
    rate: z
      .int()
      .min(80)
      .max(450)
      .default(175)
      .describe("Words a minute. 150 to 220 sounds natural."),
  }),
  run: ({ text, voice, rate }) => synthesize(text, rate, voice),
});

export const ttsTools: readonly Tool[] = [synthesizeSpeechTool];

export { ttsExtraTools } from "./extra";
