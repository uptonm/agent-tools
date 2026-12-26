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
  about: "starting agents and checking cached provider usage limits",
  cardText: "Starts agents on your machine.",
  group: "work",
  abilities: { look: ["See how much of each plan is left"], change: [] },
  readsShow: "how much of each provider plan is left",
  runsOn: "hosted",
  access: "off",
  fields,
  connection,
  tools: [usageLimits],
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
