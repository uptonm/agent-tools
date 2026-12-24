import type { Part, Tool } from "@agent-tools/internal";
import { calendarChanges, calendarTools } from "./tools/calendar";
import { driveChanges, driveTools } from "./tools/drive";
import { gmailChanges, gmailTools } from "./tools/gmail";

/**
 * The one switch for the tools that change something through Google's servers.
 * Google may ask the owner about such a change once more, and Approvals can't
 * pass that on yet. While this is false, nobody is offered these tools. Say the
 * same in `docs/setup.md`.
 */
export const OFFERS_CHANGES = false as boolean;

const offered = (tools: readonly Tool[], changes: readonly Tool[]) =>
  OFFERS_CHANGES ? [...tools, ...changes] : tools;

/** The only connector with several levels: an agent that plans a day has no need for the mail. */
export const parts: readonly [Part, ...Part[]] = [
  {
    id: "google/gmail",
    label: "Gmail",
    startsWith: "off",
    tools: offered(gmailTools, gmailChanges),
  },
  {
    id: "google/calendar",
    label: "Calendar",
    startsWith: "ask",
    tools: offered(calendarTools, calendarChanges),
  },
  {
    id: "google/drive",
    label: "Drive",
    startsWith: "off",
    tools: offered(driveTools, driveChanges),
  },
];
