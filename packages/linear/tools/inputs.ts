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

export const pageToken = text()
  .optional()
  .describe(
    "nextPageToken from the page before, with everything else the same.",
  );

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

/** Several names in one text, as every input is one value. */
const listOf = <Item extends z.ZodType<unknown, string>>(item: Item) =>
  text()
    .transform((names) =>
      names
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name !== ""),
    )
    .pipe(z.array(item).min(1));

export const labels = listOf(text());

/** For updates: the fields to empty. */
export const clear = <const Fields extends readonly [string, ...string[]]>(
  fields: Fields,
) =>
  listOf(z.enum(fields))
    .optional()
    .describe(`What to empty, with commas in between: ${fields.join(", ")}.`);

export const estimate = z
  .int()
  .min(0)
  .max(64)
  .optional()
  .describe("The estimate, in points of the team's scale.");

export const cycle = text()
  .optional()
  .describe(
    'A cycle of the issue\'s team: its number, name or UUID, or "active" for the one that runs now.',
  );

export const date = z.iso.date().optional();

export const documentRef = text().describe(
  "The document's exact title or UUID. Refused when several match.",
);

export const commentRef = z
  .guid()
  .transform((ref) => ref.toLowerCase())
  .describe("The comment's ID, from linear_list_comments.");

export const projectState = text()
  .optional()
  .describe(
    "A project status by name or UUID, or a type such as started when only one status has it. linear_list_states has them.",
  );

export const lead = text()
  .optional()
  .describe('The lead: "me", an email, an exact name or a UUID.');

export const overview = text()
  .optional()
  .describe("The long text of the project's own page, in Markdown.");

/** For updates. `ref` is the input that says what to update. */
export const hasChanges =
  (ref: string) =>
  (input: Record<string, unknown>): boolean =>
    Object.entries(input).some(
      ([key, value]) => key !== ref && value !== undefined,
    );
