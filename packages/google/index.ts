import type { Connector } from "@agent-tools/internal";
import { readAccessToken } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { OFFERS_CHANGES, parts } from "./parts";

export const google: Connector = {
  service: "google",
  label: "Google",
  about: "email, calendar and files",
  cardText: "Gmail, Calendar and Drive.",
  group: "work",
  abilities: {
    look: ["Read and search email", "See your calendar", "Read files in Drive"],
    change: OFFERS_CHANGES
      ? [
          "Sort, label and trash email",
          "Write, answer and send email",
          "Plan events and invite guests",
          "Change and share files, Docs and Sheets",
        ]
      : ["Sort, label and trash email", "Change labels and filters"],
  },
  runsOn: "hosted",
  access: parts,
  fields: {},
  connection,
  api: () => import("./api"),
  tools: parts.flatMap(({ tools }) => tools),
  status: async (context) => checkStatus(await readAccessToken(context)),
};
