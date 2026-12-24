import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../assistant-tool";
import { planAutomationSwitch } from "../operations/automations";
import { exactRef } from "./inputs";

export const switchAutomationTool = definePreviewedTool({
  name: "assistant_switch_automation",
  description:
    "Switch a Home Assistant automation on or off, so it does or doesn't run by itself. Needs confirm: true.",
  effect: "destructive",
  careful: "Can stop automations",
  input: z.strictObject({
    automation: exactRef("automation"),
    action: z.enum(["on", "off"]).describe("What to do."),
  }),
  action: ({ automation, action }) =>
    `switch the automation "${automation}" ${action}`,
  ...planned(planAutomationSwitch),
});
