import type { Tool } from "@agent-tools/internal";
import { createEventTool } from "./create-event";
import { createMeetingTool } from "./create-meeting";
import { deleteEventTool } from "./delete-event";
import { getAgendaTool } from "./get-agenda";
import { getEventTool } from "./get-event";
import { getFreeBusyTool } from "./get-free-busy";
import { listCalendarsTool } from "./list-calendars";
import { listEventsTool } from "./list-events";
import { respondToInvitationTool } from "./respond-to-invitation";
import { updateEventTool } from "./update-event";

export const calendarTools: readonly Tool[] = [
  ...getAgendaTool,
  ...listEventsTool,
  ...getEventTool,
  ...listCalendarsTool,
  ...getFreeBusyTool,
  createEventTool,
  createMeetingTool,
  updateEventTool,
  deleteEventTool,
  respondToInvitationTool,
];
