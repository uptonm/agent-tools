import { z } from "zod";
export const limit = z.int().min(1).max(100).default(20);
export const cursor = z
  .string()
  .min(1)
  .optional()
  .describe("Pass starting_after from the preceding page.");
export const email = z.email().optional();
