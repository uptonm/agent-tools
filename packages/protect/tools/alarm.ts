import { planned } from "@agent-tools/internal";
import { z } from "zod";
import {
  listAlarmProfiles,
  planArming,
  planDisarming,
} from "../operations/alarm";
import { definePreviewedTool, defineProtectTool } from "../protect-tool";
import { exactRefTo } from "./inputs";

const profile = exactRefTo("alarm profile").describe(
  "The alarm profile's ID or exact name, from protect_list_alarm_profiles.",
);

export const alarmTools = [
  defineProtectTool({
    name: "protect_list_alarm_profiles",
    description:
      "List the ways to arm UniFi Protect's alarm, such as Away or Night, and whether one is on.",
    effect: "read",
    input: z.strictObject({}),
    run: (_input, client) => listAlarmProfiles(client),
  }),
  definePreviewedTool({
    name: "protect_arm_alarm",
    description: "Arm UniFi Protect's alarm. Needs confirm: true.",
    effect: "destructive",
    careful: "Can set off alarms",
    input: z.strictObject({ profile }),
    action: ({ profile }) => `arm the alarm "${profile}"`,
    ...planned(planArming),
  }),
  definePreviewedTool({
    name: "protect_disarm_alarm",
    description:
      "Turn UniFi Protect's alarm off, also while it goes off. Needs confirm: true.",
    effect: "destructive",
    careful: "Turns the alarm off",
    input: z.strictObject({
      profile: profile
        .optional()
        .describe(
          "The alarm profile's ID or exact name. Only needed when several are on.",
        ),
    }),
    action: ({ profile }) =>
      profile ? `turn off the alarm "${profile}"` : "turn off the alarm",
    ...planned(planDisarming),
  }),
];
