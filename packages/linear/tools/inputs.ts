import { z } from "zod";
import { isUuid } from "../operations/find/pick-one";
import { PRIORITIES } from "../operations/priority";

/** Inputs that several tools share, so they read the same everywhere. */

export const text = () => z.string().trim().min(1);

export const issueRef = text()
  .regex(
    /^([A-Za-z][A-Za-z0-9]*-\d+|[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})$/,
    "Must be an identifier such as ENG-123, or a UUID.",
  )
  .transform((ref) => (isUuid(ref) ? ref.toLowerCase() : ref.toUpperCase()))
  .describe("The issue's identifier, such as ENG-123, or its UUID.");

export const projectRef = text().describe(
  "The project's exact name or UUID. Refused when several match.",
);

export const limit = (byDefault: number) =>
  z
    .int()
    .min(1)
    .max(100)
    .default(byDefault)
    .describe("How many to return at most.");

export const teamToRead = text()
  .optional()
  .describe(
    "The team's key, exact name or UUID. Defaults to the default team on the Connectors page, if there is one.",
  );

export const assignee = text()
  .optional()
  .describe(
    'The assignee: "me", an email, an exact name or a UUID. Refused when several match.',
  );

export const priority = z.enum(PRIORITIES).optional().describe("The priority.");

export const description = text()
  .optional()
  .describe("The description, in Markdown.");

/** For updates. `ref` is the input that says what to update. */
export const hasChanges =
  (ref: string) =>
  (input: Record<string, unknown>): boolean =>
    Object.entries(input).some(
      ([key, value]) => key !== ref && value !== undefined,
    );
