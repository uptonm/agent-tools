import { z } from "zod";
import { setSleepTimer } from "../operations/sleep-timer";
import { parseTime } from "../operations/time";
import { defineSonosTool } from "../sonos-tool";
import { groupRoom, text } from "./inputs";

const LONGEST = 24 * 3600 - 1;

const toSeconds = (duration: string) =>
  duration.toLowerCase() === "off" ? 0 : parseTime(duration);

const isDuration = (duration: string) =>
  (toSeconds(duration) ?? Number.POSITIVE_INFINITY) <= LONGEST;

export const setSleepTimerTool = defineSonosTool({
  name: "sonos_set_sleep_timer",
  description:
    "Set or cancel the sleep timer of a Sonos group. It replaces an earlier one. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({
    room: groupRoom,
    duration: text()
      .refine(
        isDuration,
        "Must look like 30m, 1h, 90 or 1:30:00 and be under a day, or be off.",
      )
      .describe(
        "How long to play on: 30m, 1h, 1:30:00, or 90 for seconds. Use off to cancel.",
      ),
  }),
  action: ({ room, duration }) =>
    `set the sleep timer in ${room} to ${duration}`,
  run: ({ room, duration }, client) =>
    setSleepTimer(client, room, toSeconds(duration) ?? 0),
});
