import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../assistant-tool";
import { LOCK_ACTIONS, planLockChange } from "../operations/openings";
import { exactRef } from "./inputs";

export const controlLockTool = definePreviewedTool({
  name: "assistant_control_lock",
  description:
    "Lock or unlock a door in Home Assistant, or open it if the lock can. Needs confirm: true.",
  effect: "destructive",
  careful: "Opens a lock",
  input: z.strictObject({
    lock: exactRef("lock"),
    action: z
      .enum(LOCK_ACTIONS)
      .describe("What to do. open also opens the door, not just the lock."),
    code: z
      .string()
      .min(1)
      .optional()
      .describe("The lock's code, if it asks for one."),
  }),
  secretInputs: ["code"],
  action: ({ lock, action }) => `${action} the lock "${lock}"`,
  ...planned(planLockChange),
});
