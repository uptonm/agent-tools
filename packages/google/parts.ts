import type { Part } from "@agent-tools/internal";
import { calendarTools } from "./tools/calendar";
import { driveTools } from "./tools/drive";
import { gmailTools } from "./tools/gmail";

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
    startsWith: "read",
    tools: calendarTools,
  },
  {
    id: "google/drive",
    label: "Drive",
    startsWith: "off",
    tools: driveTools,
  },
];
