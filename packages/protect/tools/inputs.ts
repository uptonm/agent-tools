import { z } from "zod";
import { parseSince } from "../operations/events";

/** Inputs that several tools share, so they read the same everywhere. */

export const text = () => z.string().trim().min(1);

export const refTo = (what: string) =>
  text().describe(
    `The ${what}'s ID or name, or a part of the name that only it has.`,
  );

/** For changing something, where guessing from a part of a name isn't safe. */
export const exactRefTo = (what: string) =>
  text().describe(`The ${what}'s ID or exact name.`);

export const full = z
  .boolean()
  .default(false)
  .describe(
    "Return every field Protect has. This can be very long, so prefer the matching get command for one item.",
  );

export const since = (byDefault: string) =>
  text()
    .refine(
      (value) => parseSince(value, Date.now()) !== undefined,
      "Must be like 30m, 24h or 7d, or a date.",
    )
    .default(byDefault)
    .describe("How far back to look: 30m, 24h, 7d, or a date and time.");

export const limit = (byDefault: number) =>
  z
    .int()
    .min(1)
    .max(200)
    .default(byDefault)
    .describe("How many to return at most, newest first.");
