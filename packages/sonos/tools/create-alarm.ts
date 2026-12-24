import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { planNewAlarm } from "../operations/alarms";
import { definePreviewedTool } from "../sonos-tool";
import {
  alarmDays,
  alarmDuration,
  alarmFavorite,
  alarmGroup,
  alarmRoom,
  alarmTime,
  alarmVolume,
} from "./alarm-inputs";

export const createAlarmTool = definePreviewedTool({
  name: "sonos_create_alarm",
  description:
    "Make a Sonos alarm. It will play out loud at its time. Needs confirm: true.",
  effect: "write",
  // It rings when nobody is asked any more.
  careful: "Plays out loud later",
  input: z.strictObject({
    room: alarmRoom,
    time: alarmTime,
    recurrence: alarmDays.optional(),
    volume: alarmVolume.optional().describe("From 0 to 100. 20 when missing."),
    favorite: alarmFavorite,
    duration: alarmDuration,
    includesGroup: alarmGroup,
  }),
  action: ({ room, time }) => `make an alarm at ${time.slice(0, 5)} in ${room}`,
  ...planned(planNewAlarm),
});
