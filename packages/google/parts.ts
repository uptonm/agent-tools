import type { Part } from "@agent-tools/internal";
import { calendarEventTools, calendarTools } from "./tools/calendar";
import { driveFileTools, driveTools } from "./tools/drive";
import { gmailTools, gmailWriteTools } from "./tools/gmail";

export const parts: readonly [Part, ...Part[]] = [
  {
    id: "google/gmail",
    label: "Gmail",
    startsWith: "off",
    tools: gmailTools,
  },
  {
    id: "google/gmail-write",
    label: "Gmail: write and send",
    startsWith: "off",
    tools: gmailWriteTools,
  },
  {
    id: "google/calendar",
    label: "Calendar",
    startsWith: "read",
    tools: calendarTools,
  },
  {
    id: "google/calendar-events",
    label: "Calendar: change events",
    startsWith: "ask",
    tools: calendarEventTools,
  },
  {
    id: "google/drive",
    label: "Drive",
    startsWith: "off",
    tools: driveTools,
  },
  {
    id: "google/drive-files",
    label: "Drive: change and share files",
    startsWith: "off",
    tools: driveFileTools,
  },
];
