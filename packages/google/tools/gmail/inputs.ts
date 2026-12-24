import { z } from "zod";
import { limit, list, pageToken, text } from "../inputs";

/** Inputs that several Gmail tools share. */

export const q = text()
  .optional()
  .describe(
    'A Gmail search, as in its search box: "is:unread from:boss newer_than:7d".',
  );

export const ids = list()
  .optional()
  .describe("Message IDs, separated by commas. Use this or q.");

export const labelIds = list()
  .optional()
  .describe(
    "Only with all of these label IDs, separated by commas: INBOX,UNREAD.",
  );

const includeSpamTrash = z
  .boolean()
  .default(false)
  .describe("Also look in Spam and Trash.");

/** Gmail's largest page is 500. */
export const search = { q, limit: limit(25, 500), pageToken, includeSpamTrash };

export const toSearch = <Input extends { limit: number }>({
  limit: maxResults,
  ...input
}: Input) => ({ ...input, maxResults });
