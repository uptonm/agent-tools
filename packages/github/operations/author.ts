import { z } from "zod";

/** Ask for this wherever a query needs to know who did something. */
export const AUTHOR = "author { __typename login }";

/** A login, or null for a deleted account. Bots get gh's `app/` prefix, which search understands too. */
export const authorSchema = z
  .object({ __typename: z.string(), login: z.string() })
  .nullable()
  .transform((author) => {
    if (!author) return null;
    return author.__typename === "Bot" ? `app/${author.login}` : author.login;
  });
