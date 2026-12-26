import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { LEVEL_NAMES } from "./levels";
import { readMachine } from "./operations/machine";
import { readModels } from "./operations/models";
import { usageLimits } from "./tools/usage-limits";

export { usageLimits };

/**
 * Worker scheduling uses the separate adapter in `workers.ts`.
 */
export const t3Code: Connector = {
  service: "t3-code",
  label: "T3 Code",
  about: "starting agents, reading their threads and checking usage limits",
  cardText: "Starts agents on your machine.",
  group: "work",
  abilities: {
    look: [
      "Read threads, projects, pull requests and issues",
      "See how much of each plan is left",
    ],
    change: ["Start and message workers with your approval"],
  },
  readsShow: "how much of each plan is left",
  permissionNote:
    "T3 Code has one sign-in. A worker you approve can use the access it has on that machine.",
  runsOn: "hosted",
  access: "off",
  fields,
  connection,
  tools: [usageLimits],
  api: () => import("./api"),
  async status(context) {
    const client = await connect(context);
    const { name, version } = await readMachine(client);
    const { highestLevel } = await readModels(client);
    return {
      machine: name,
      "highest access": LEVEL_NAMES[highestLevel],
      version,
    };
  },
};
