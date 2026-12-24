import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { ACTIONS, controlSwitch } from "../operations/control";
import { exactRef } from "./inputs";

export const controlSwitchTool = defineAssistantTool({
  name: "assistant_control_switch",
  description:
    "Turn a Home Assistant switch on or off. It can cut the power of whatever is behind it, or open a gate. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: true,
  input: z.strictObject({
    switch: exactRef("switch"),
    action: z.enum(ACTIONS).describe("What to do."),
  }),
  action: (input) =>
    `${input.action === "toggle" ? "toggle" : `turn ${input.action}`} the switch "${input.switch}"`,
  run: (input, client) =>
    controlSwitch(client, { ref: input.switch, action: input.action }),
});
