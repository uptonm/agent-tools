import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { planAlarmChange } from "../operations/alarms";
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
import { alarmId } from "./inputs";

export const updateAlarmTool = definePreviewedTool({
  name: "sonos_update_alarm",
  description:
    "Change a Sonos alarm: its time, days, room, volume or sound. What you leave out stays. Needs confirm: true.",
  effect: "destructive",
  careful: "Plays out loud later",
  input: z
    .strictObject({
      id: alarmId,
      time: alarmTime.optional(),
      recurrence: alarmDays.optional(),
      room: alarmRoom.optional(),
      volume: alarmVolume.optional(),
      favorite: alarmFavorite.describe(
        "What it plays: a favorite's exact name, from sonos_list_favorites.",
      ),
      duration: alarmDuration,
      includesGroup: alarmGroup,
    })
    .refine(
      ({ id: _id, ...changes }) =>
        Object.values(changes).some((value) => value !== undefined),
      "Nothing to change. Send at least one setting.",
    ),
  action: ({ id }) => `change alarm ${id}`,
  ...planned(planAlarmChange),
});
