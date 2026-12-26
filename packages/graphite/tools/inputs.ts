import { z } from "zod";

/** gt has no way to say that a name isn't a flag, and git allows no such name. */
export const branch = z
  .string()
  .trim()
  .regex(/^[^-]/, "A branch's name can't start with a dash.");

export const branchToRead = branch
  .optional()
  .describe("The branch. Defaults to the one that's checked out.");

export const navigationSteps = z.int().positive().default(1);
