import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { lines, parts } from "../../lines";
import { eventLines } from "../../operations/calendar/describe-event";
import { ownTimeZone } from "../../operations/calendar/new-event";
import { readEvent, respondToEvent } from "../../servers/calendar";
import { text } from "../inputs";
import { eventId, onCalendar } from "./write-inputs";

const ANSWERS = {
  yes: "accepted",
  no: "declined",
  maybe: "tentative",
} as const;

export const respondToInvitationTool = defineServerTool("calendarEvents", {
  name: "google_calendar_respond_to_invitation",
  title: "Answer an invitation",
  description:
    "Say yes, no or maybe to an invitation in Google Calendar. Who invited me sees the answer. Needs confirm: true.",
  effect: "destructive",
  careful: "Sends to other people",
  input: z.strictObject({
    eventId,
    answer: z.enum(["yes", "no", "maybe"]).describe("The answer."),
    comment: text().optional().describe("A note for who invited me."),
    calendarId: onCalendar,
  }),
  privateInputs: ["comment"],
  action: ({ eventId, answer }) => `answer ${answer} to event ${eventId}`,
  async preview({ eventId, calendarId, answer }, google) {
    const [event, timeZone] = await Promise.all([
      readEvent(google, calendarId, eventId),
      ownTimeZone(google),
    ]);
    return parts(
      `Answers ${answer} to this invitation:`,
      lines(eventLines(event, timeZone)),
    );
  },
  run: ({ eventId, calendarId, answer, comment }, google) =>
    respondToEvent(google, calendarId, eventId, {
      responseStatus: ANSWERS[answer],
      responseComment: comment,
    }),
});
