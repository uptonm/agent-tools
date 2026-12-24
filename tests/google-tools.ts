import { google } from "@agent-tools/google";
import { calendarChanges } from "../packages/google/tools/calendar";
import { driveChanges } from "../packages/google/tools/drive";
import { gmailChanges } from "../packages/google/tools/gmail";

/** The tools that `packages/google/parts.ts` has the switch for. */
export const changesThroughServers = [
  ...gmailChanges,
  ...calendarChanges,
  ...driveChanges,
];

/** Every tool for Google, also while some aren't offered. */
export const googleTools = [
  ...new Set([...google.tools, ...changesThroughServers]),
];
