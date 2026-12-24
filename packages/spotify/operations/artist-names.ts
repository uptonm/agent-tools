import { z } from "zod";

/** "Simon, Garfunkel" */
export const artistNames = z
  .array(z.object({ name: z.string() }))
  .default([])
  .transform((artists) => artists.map(({ name }) => name).join(", "));
