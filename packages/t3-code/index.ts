import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { LEVEL_NAMES } from "./levels";
import { readMachine } from "./operations/machine";
import { readModels } from "./operations/models";

/**
 * It has no tools. What runs workers is behind `workers.ts`, and tools for that
 * are named for what they do, so another one can take its place. It isn't in
 * the catalog until something uses it.
 */
export const t3Code: Connector = {
  service: "t3-code",
  label: "T3 Code",
  about: "starting agents on the owner's machine",
  cardText: "Starts agents on your machine.",
  group: "work",
  abilities: { look: [], change: [] },
  onlyFor: "the queue",
  runsOn: "hosted",
  access: "off",
  fields,
  connection,
  tools: [],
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
