import { z } from "zod";

/** Inputs that several tools share, so they read the same everywhere. */

export const text = () => z.string().trim().min(1);

/** Comma-separated, because a flag of the CLI holds one value. */
export const list = () =>
  text().transform((value) => [
    ...new Set(
      value
        .split(",")
        .map((each) => each.trim())
        .filter(Boolean),
    ),
  ]);

export const limit = (byDefault: number, max: number) =>
  z
    .int()
    .min(1)
    .max(max)
    .default(byDefault)
    .describe("How many to return at most.");

export const pageToken = text()
  .optional()
  .describe("nextPageToken from the page before.");

/** Plain addresses, without names. */
export const emails = () =>
  list().refine(
    (all) => all.every((each) => z.email().safeParse(each).success),
    "Must be email addresses, separated by commas: ann@example.com,ben@example.com.",
  );
