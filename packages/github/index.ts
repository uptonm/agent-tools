import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { tools } from "./tools";

export { readRelease } from "./operations/release-files";

export const github: Connector = {
  service: "github",
  label: "GitHub",
  about: "repositories, pull requests, issues and builds",
  cardText: "Repos, pull requests and issues.",
  group: "work",
  abilities: {
    look: [
      "Read pull requests and issues",
      "Read and search code",
      "See releases, builds and their logs",
    ],
    change: [
      "Open, change and merge pull requests",
      "Open and answer issues",
      "Change files and start builds",
    ],
  },
  runsOn: "hosted",
  access: "ask",
  fields,
  connection,
  tools,
  status: async (context) => checkStatus(await connect(context, "look")),
};
