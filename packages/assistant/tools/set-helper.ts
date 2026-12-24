import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../assistant-tool";
import { planHelperChange } from "../operations/helpers";
import { exactRef } from "./inputs";

export const setHelperTool = definePreviewedTool({
  name: "assistant_set_helper",
  description:
    "Set the value of a Home Assistant helper, which automations may react to. Needs confirm: true.",
  effect: "destructive",
  careful: "Can set off automations",
  input: z.strictObject({
    helper: exactRef("helper").describe(
      "The helper's full name or its entity id, from assistant_list_helpers.",
    ),
    value: z
      .string()
      .describe(
        "The new value: on or off, a number, one of the choices, a text, or a date and time such as 2026-12-31 18:30.",
      ),
  }),
  // A text helper can hold a password.
  privateInputs: ["value"],
  action: ({ helper }) => `set the helper "${helper}"`,
  ...planned(planHelperChange),
});
