import { z } from "zod";

/** Inputs that several tools share, so they read the same everywhere. */

export const monitor = z
  .string()
  .trim()
  .min(1)
  .describe(
    "The monitor's id or exact name, in any case. Refused when several match.",
  );
