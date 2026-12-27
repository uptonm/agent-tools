/**
 * The site before anybody used it, with only Home Connection set up, after some
 * weeks of use, and when things went wrong. Each goes on from the one before.
 */
export const STATES = [
  "new",
  "home only",
  "in use",
  "connectors need attention",
  "in trouble",
] as const;
export type State = (typeof STATES)[number];
