import type { Part } from "@agent-tools/internal";
import { calendarTools } from "./tools/calendar";
import { driveTools } from "./tools/drive";
import { gmailTools } from "./tools/gmail";

/** The only connector with several levels: an agent that plans a day has no need for the mail. */
export const parts: readonly [Part, ...Part[]] = [
  {
    id: "google/gmail",
    label: "Gmail",
    startsWith: "off",
    tools: gmailTools,
  },
  {
    id: "google/calendar",
    label: "Calendar",
    startsWith: "ask",
    tools: calendarTools,
  },
  {
    id: "google/drive",
    label: "Drive",
    startsWith: "off",
    tools: driveTools,
  },
];
