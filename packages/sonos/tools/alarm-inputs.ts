import { z } from "zod";
import { parseDays } from "../operations/alarms";
import { parseTime } from "../operations/time";
import { level, onOff, room, text } from "./inputs";

/** What an alarm is set to. Both the tool that makes one and the one that changes one take these. */

const DAY = 24 * 3600;

const twoDigits = (number: number) => String(number).padStart(2, "0");

/** As an alarm has it: `07:00:00`. */
const toClock = (seconds: number) =>
  [seconds / 3600, (seconds / 60) % 60, seconds % 60]
    .map((part) => twoDigits(Math.floor(part)))
    .join(":");

export const alarmTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Must be like 07:00 or 18:30.")
  .transform((time) => `${time}:00`)
  .describe("When it rings, in the speakers' time zone: 07:00 or 18:30.");

export const alarmDays = text()
  .transform((days, context) => {
    const recurrence = parseDays(days);
    if (recurrence) return recurrence;
    context.addIssue(
      "Must be once, daily, weekdays, weekends, or days such as mon,wed,fri.",
    );
    return z.NEVER;
  })
  .describe("once, daily, weekdays, weekends, or days: mon,wed,fri.");

export const alarmRoom = room;

export const alarmVolume = level;

export const alarmFavorite = text()
  .optional()
  .describe(
    "What it plays: a favorite's exact name, from sonos_list_favorites. The Sonos chime when missing.",
  );

export const alarmDuration = text()
  .transform((duration, context) => {
    const seconds = parseTime(duration);
    if (seconds !== undefined && seconds >= 60 && seconds < DAY) {
      return toClock(seconds);
    }
    context.addIssue("Must be like 30m or 1h, from a minute to under a day.");
    return z.NEVER;
  })
  .optional()
  .describe("How long it rings at most: 30m or 1h.");

export const alarmGroup = onOff(
  "Whether the rooms grouped with this one ring too.",
);
