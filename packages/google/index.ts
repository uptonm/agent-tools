import type { Connector } from "@agent-tools/internal";
import { readAccessToken } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { parts } from "./parts";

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
  access: parts,
  fields: {},
  connection,
  tools: parts.flatMap(({ tools }) => tools),
  status: async (context) => checkStatus(await readAccessToken(context)),
};
