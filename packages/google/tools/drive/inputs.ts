import { text } from "../inputs";

export const file = text().describe(
  "The file's ID or exact name. Refused when several match.",
);

export const name = text().describe("What to call it.");

export const folder = text()
  .optional()
  .describe(
    "The ID or exact name of a folder that only I can open. The top of My Drive by default.",
  );
