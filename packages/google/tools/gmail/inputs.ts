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

/** Reading each message costs a request, and Gmail limits those per minute. */
const MAX_WITH_DETAILS = 100;

export const details = (what: string) =>
  z
    .boolean()
    .default(false)
    .describe(`Add ${what}. Up to ${MAX_WITH_DETAILS} at a time.`);

type Detailed = { details: boolean; limit: number };

/** For `refine`, on a search that takes `details`. */
export const fewWithDetails: [
  (input: Detailed) => boolean,
  { path: string[]; message: string },
] = [
  ({ details, limit }) => !details || limit <= MAX_WITH_DETAILS,
  {
    path: ["limit"],
    message: `Can be ${MAX_WITH_DETAILS} at most with details.`,
  },
];

export const toSearch = <Input extends { limit: number }>({
  limit: maxResults,
  ...input
}: Input) => ({ ...input, maxResults });
