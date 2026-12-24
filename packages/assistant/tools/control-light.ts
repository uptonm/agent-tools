import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { parseColor } from "../operations/color";
import { ACTIONS, controlLight } from "../operations/control";
import { looseRef } from "./inputs";

const color = z.string().transform((value, context) => {
  const parsed = parseColor(value);
  if (parsed) return parsed;
  context.addIssue("Must be a name, #3050ff or 48,80,255.");
  return z.NEVER;
});

export const controlLightTool = defineAssistantTool({
  name: "assistant_control_light",
  description:
    "Turn a Home Assistant light on or off, or set its brightness and color. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z
    .strictObject({
      light: looseRef("light"),
      action: z.enum(ACTIONS).describe("What to do."),
      brightness: z
        .number()
        .min(0)
        .max(100)
        .optional()
        .describe("In percent. Not with off."),
      color: color
        .optional()
        .describe("A name such as blue, #3050ff, or 48,80,255. Not with off."),
    })
    .refine(
      ({ action, brightness, color }) =>
        action !== "off" || (brightness === undefined && color === undefined),
      "brightness and color can't be used with off.",
    ),
  action: ({ light, action }) =>
    `${action === "toggle" ? "toggle" : `turn ${action}`} the light "${light}"`,
  run: ({ light, action, brightness, color }, client) =>
    controlLight(client, {
      light,
      action,
      ...(brightness !== undefined && {
        brightness_pct: Math.round(brightness),
      }),
      ...color,
    }),
});
