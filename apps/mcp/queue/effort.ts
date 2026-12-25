import type { Settings } from "../db/queue";

/**
 * How hard a model thinks, for workers and readers alike. High, until the
 * owner picks something else: what runs the workers starts lower by itself.
 */
export const effortOf = (
  { efforts }: Pick<Settings, "efforts">,
  model: string,
) => efforts[model] ?? "high";
