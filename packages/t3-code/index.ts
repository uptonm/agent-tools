import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { LEVEL_NAMES } from "./levels";
import { readMachine } from "./operations/machine";
import { readChoices } from "./operations/models";

/**
 * It has no tools, and never gets any: see threads.ts. It isn't in the catalog
 * yet, because its page would be empty.
 */
export const t3Code: Connector = {
  service: "t3-code",
  label: "T3 Code",
  about: "starting agents on the owner's machine",
  cardText: "Starts agents on your machine.",
  group: "work",
  abilities: { look: [], change: [] },
  onlyFor: "Start",
  runsOn: "hosted",
  access: "off",
  fields,
  connection,
  tools: [],
  async status(context) {
    const client = await connect(context);
    const { name, version } = await readMachine(client);
    const { highestLevel } = await readChoices(client);
    return {
      machine: name,
      "highest access": LEVEL_NAMES[highestLevel],
      version,
    };
  },
};
