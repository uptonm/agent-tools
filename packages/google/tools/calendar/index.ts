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
];

/** For changing events. A part of its own, because looking can start without asking. */
export const calendarEventTools: readonly Tool[] = [
  createEventTool,
  createMeetingTool,
  updateEventTool,
  deleteEventTool,
  respondToInvitationTool,
];
