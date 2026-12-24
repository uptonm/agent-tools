import { z } from "zod";
import { definePreviewedTool } from "../assistant-tool";
import { ACTIONS, controlSwitch, describeSwitch } from "../operations/control";
import { exactRef } from "./inputs";

export const controlSwitchTool = definePreviewedTool({
  name: "assistant_control_switch",
  description:
    "Turn a Home Assistant switch on or off. It can cut the power of whatever is behind it, or open a gate. Needs confirm: true.",
  effect: "destructive",
  careful: "Can open a gate",
  input: z.strictObject({
    switch: exactRef("switch"),
    action: z.enum(ACTIONS).describe("What to do."),
  }),
  action: (input) =>
    `${input.action === "toggle" ? "toggle" : `turn ${input.action}`} the switch "${input.switch}"`,
  preview: (input, client) =>
    describeSwitch(client, { ref: input.switch, action: input.action }),
  run: (input, client) =>
    controlSwitch(client, { ref: input.switch, action: input.action }),
});
