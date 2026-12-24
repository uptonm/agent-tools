import { z } from "zod";

export const creatorSchema = z
  .object({ username: z.string().optional(), email: z.string().optional() })
  .optional()
  .transform((creator) => creator?.username ?? creator?.email ?? null);
