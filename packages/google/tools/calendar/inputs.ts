import { z } from "zod";
import { list, text } from "../inputs";

/** Inputs that several Calendar tools share. */

const FORMATS = [z.iso.date(), z.iso.datetime({ offset: true })];

/** One string rather than a union, which could not be a flag of the CLI. */
export const moment = () =>
  text().refine(
    (value) => FORMATS.some((format) => format.safeParse(value).success),
    "Must be a date such as 2026-07-17, or a time with its offset such as 2026-07-17T09:00:00Z.",
  );

export const calendarIds = list().optional();

export const calendarId = text().describe(
  "The calendar's ID. primary is the main one.",
);
