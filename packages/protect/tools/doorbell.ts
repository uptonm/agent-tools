import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { planChimeVolume } from "../operations/chime-volume";
import {
  planDoorbellMessage,
  READY_MESSAGES,
} from "../operations/doorbell-message";
import { definePreviewedTool } from "../protect-tool";
import { exactRefTo, text } from "./inputs";

export const doorbellTools = [
  definePreviewedTool({
    name: "protect_set_doorbell_message",
    description:
      "Show a message on the screen of a UniFi Protect doorbell, for everyone at the door. Needs confirm: true.",
    effect: "destructive",
    careful: "Others see it",
    input: z
      .strictObject({
        camera: exactRefTo("doorbell"),
        text: text()
          .max(30)
          .optional()
          .describe("The message, up to 30 letters."),
        ready: z
          .enum(READY_MESSAGES)
          .optional()
          .describe("One of the doorbell's own messages, instead of text."),
        minutes: z
          .int()
          .min(1)
          .max(10_080)
          .optional()
          .describe(
            "How long it stays, before the usual text is back. As long as the doorbell's own setting says when missing.",
          ),
      })
      .refine(
        ({ text, ready }) => (text === undefined) !== (ready === undefined),
        "Send either text or ready.",
      ),
    privateInputs: ["text"],
    action: ({ camera }) => `change the message on doorbell ${camera}`,
    ...planned(planDoorbellMessage),
  }),
  definePreviewedTool({
    name: "protect_set_chime_volume",
    description:
      "Set how loud a UniFi Protect chime rings for a doorbell. Needs confirm: true.",
    effect: "destructive",
    careful: "Can mute the doorbell",
    input: z.strictObject({
      chime: exactRefTo("chime"),
      volume: z.int().min(0).max(100).describe("Percent. 0 is silent."),
      doorbell: exactRefTo("doorbell")
        .optional()
        .describe(
          "The ID or exact name of one doorbell. All that ring this chime when missing.",
        ),
    }),
    action: ({ chime, volume }) => `set the volume of ${chime} to ${volume}%`,
    ...planned(planChimeVolume),
  }),
];
