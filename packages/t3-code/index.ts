import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { LEVEL_NAMES } from "./levels";
import { readMachine } from "./operations/machine";
import { readModels } from "./operations/models";

export const t3Code: Connector = {
  service: "t3-code",
  label: "T3 Code",
  about: "starting agents on the owner's machine",
  cardText: "Starts agents on your machine.",
  group: "work",
  abilities: {
    look: ["Read threads, projects, pull requests and issues"],
    change: ["Start and message workers with your approval"],
  },
  readsShow: "thread history and project information",
  permissionNote:
    "T3 Code has one sign-in. A worker you approve can use the access it has on that machine.",
  runsOn: "hosted",
  access: "off",
  fields,
  connection,
  tools: [],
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
