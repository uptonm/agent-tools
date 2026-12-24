import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { controlClimate, HVAC_MODES } from "../operations/control";
import { looseRef } from "./inputs";

export const controlClimateTool = defineAssistantTool({
  name: "assistant_control_climate",
  description:
    "Set a Home Assistant thermostat's temperature, its mode, or both. Needs confirm: true.",
  effect: "destructive",
  careful: "Changes the heating",
  input: z
    .strictObject({
      climate: looseRef("thermostat"),
      temperature: z
        .number()
        .optional()
        .describe("The target, in Home Assistant's own unit."),
      mode: z.enum(HVAC_MODES).optional().describe("The mode."),
    })
    .refine(
      ({ temperature, mode }) =>
        temperature !== undefined || mode !== undefined,
      "Give a temperature, a mode, or both.",
    ),
  action: ({ climate, temperature, mode }) =>
    `set the thermostat "${climate}" to ${[mode, temperature].filter((each) => each !== undefined).join(", ")}`,
  run: (input, client) => controlClimate(client, input),
});
