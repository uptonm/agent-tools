import { text } from "../inputs";

export const file = text().describe(
  "The file's ID or exact name. Refused when several match.",
);
