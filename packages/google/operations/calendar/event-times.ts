import { ToolError } from "@agent-tools/internal";
import type { CalendarEvent } from "../../servers/calendar";
import { clockAt, dayAfter, isDate, lastDay, momentOf } from "./time";

/** When something is. Whole days have dates, up to and with the last one. */
export type Times =
  | { readonly allDay: true; readonly start: string; readonly end: string }
  | { readonly allDay: false; readonly start: number; readonly end: number };

const DAY: Intl.DateTimeFormatOptions = {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
};

const dayText = (date: string) =>
  new Intl.DateTimeFormat("en-US", { ...DAY, timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );

/** `Fri, Jul 17, 2026, 9:00 AM to 10:00 AM (America/New_York)`. */
export function timesText(times: Times, timeZone: string): string {
  if (times.allDay) {
    const { start, end } = times;
    const until = end === start ? "" : ` to ${dayText(end)}`;
    return `${dayText(start)}${until}, all day`;
  }
  const { start, end } = times;
  const day = (moment: number) => clockAt(moment, timeZone).slice(0, 10);
  const clock = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  });
  const isSameDay = day(start) === day(end);
  const until = `${isSameDay ? "" : `${dayText(day(end))}, `}${clock.format(end)}`;
  return `${dayText(day(start))}, ${clock.format(start)} to ${until} (${timeZone})`;
}

const refuse = (message: string) => new ToolError("invalid_input", message);

/** Reads what the caller sent: two dates, or two times. */
export function readTimes(start: string, end: string, timeZone: string): Times {
  if (isDate(start) !== isDate(end)) {
    throw refuse("Send two dates for whole days, or two times.");
  }
  const allDay = isDate(start);
  const times: Times = allDay
    ? { allDay, start, end }
    : {
        allDay,
        start: momentOf(start, timeZone),
        end: momentOf(end, timeZone),
      };
  if (allDay ? end < start : times.end <= times.start) {
    throw refuse("It has to end after it starts.");
  }
  return times;
}

/** When an event is. Undefined when Google doesn't say. */
export function timesOf({ start, end }: CalendarEvent): Times | undefined {
  if (start?.date && end?.date) {
    return { allDay: true, start: start.date, end: lastDay(end.date) };
  }
  if (!start?.dateTime || !end?.dateTime) return undefined;
  const moment = (time: string, timeZone = "UTC") => momentOf(time, timeZone);
  return {
    allDay: false,
    start: moment(start.dateTime, start.timeZone),
    end: moment(end.dateTime, end.timeZone),
  };
}

/** The same for Google's servers, which want what the clocks show and where. */
export function timesFor(times: Times, timeZone: string) {
  return times.allDay
    ? {
        allDay: true,
        startTime: `${times.start}T00:00:00`,
        endTime: `${dayAfter(times.end)}T00:00:00`,
        timeZone,
      }
    : {
        startTime: clockAt(times.start, timeZone),
        endTime: clockAt(times.end, timeZone),
        timeZone,
      };
}
