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

/** The same from GitHub's other API. There, a bot's login ends in `[bot]`. */
export const accountSchema = z
  .object({ login: z.string(), type: z.string().default("User") })
  .nullish()
  // For a commit, GitHub may send an empty one.
  .catch(null)
  .transform((account) => {
    if (!account) return null;
    const { login, type } = account;
    return type === "Bot" ? `app/${login.replace(/\[bot\]$/, "")}` : login;
  });

/** For a filter of that API: app/name becomes name[bot]. */
export const loginOf = (username: string): string =>
  username.replace(/^app\/(.*?)(\[bot\])?$/, "$1[bot]");
