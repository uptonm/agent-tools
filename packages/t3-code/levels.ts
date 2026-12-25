import { z } from "zod";

/** How much an agent may do in T3 Code without asking, from the least to the most. */
export const levelSchema = z.enum([
  "approval-required",
  "auto-accept-edits",
  "auto",
  "full-access",
]);
export type Level = z.output<typeof levelSchema>;

export const levelsUpTo = (highest: Level): readonly Level[] =>
  levelSchema.options.slice(0, levelSchema.options.indexOf(highest) + 1);

/** What T3 Code's own pages call them. */
export const LEVEL_NAMES: Readonly<Record<Level, string>> = {
  "approval-required": "Supervised",
  "auto-accept-edits": "Auto-accept edits",
  auto: "Auto",
  "full-access": "Full access",
};
