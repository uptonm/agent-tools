import type { Connector } from "@agent-tools/internal";
import { readAccessToken } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { calendarTools } from "./tools/calendar";
import { driveTools } from "./tools/drive";
import { gmailTools } from "./tools/gmail";

export const google: Connector = {
  service: "google",
  label: "Google",
  about: "email, calendar and files",
  cardText: "Gmail, Calendar and Drive.",
  group: "work",
  abilities: {
    look: ["Read and search email", "See your calendar", "Read files in Drive"],
    change: ["Sort, label and trash email", "Change labels and filters"],
  },
  runsOn: "hosted",
  fields: {},
  connection,
  tools: [...gmailTools, ...calendarTools, ...driveTools],
  status: async (context) => checkStatus(await readAccessToken(context)),
};
