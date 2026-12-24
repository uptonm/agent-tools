import type { Tool } from "@agent-tools/internal";
import { getAgendaTool } from "./get-agenda";
import { getEventTool } from "./get-event";
import { getFreeBusyTool } from "./get-free-busy";
import { listCalendarsTool } from "./list-calendars";
import { listEventsTool } from "./list-events";

export const calendarTools: readonly Tool[] = [
  getAgendaTool,
  listEventsTool,
  getEventTool,
  listCalendarsTool,
  getFreeBusyTool,
];
