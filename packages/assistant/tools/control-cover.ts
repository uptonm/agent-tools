import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../assistant-tool";
import { COVER_ACTIONS, planCoverMove } from "../operations/openings";
import { exactRef } from "./inputs";

export const controlCoverTool = definePreviewedTool({
  name: "assistant_control_cover",
  description:
    "Open, close or stop a cover in Home Assistant: a blind, a garage door or a gate. Needs confirm: true.",
  effect: "destructive",
  careful: "Opens a door",
  input: z
    .strictObject({
      cover: exactRef("cover"),
      action: z.enum(COVER_ACTIONS).describe("What to do."),
      position: z
        .int()
        .min(0)
        .max(100)
        .optional()
        .describe("Only for the action position: 0 is closed, 100 is open."),
    })
    .refine(
      ({ action, position }) =>
        (action === "position") === (position !== undefined),
      "The action position needs a position, and the others take none.",
    ),
  action: ({ cover, action, position }) =>
    action === "position"
      ? `move the cover "${cover}" to ${position}%`
      : `${action} the cover "${cover}"`,
  ...planned(planCoverMove),
});
