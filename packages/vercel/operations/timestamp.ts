import { z } from "zod";

/** Vercel sends milliseconds. Callers get ISO dates. */
export const timestampSchema = z
  .number()
  .nullish()
  .transform((value) => (value == null ? null : new Date(value).toISOString()));
