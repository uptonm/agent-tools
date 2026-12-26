import type { HomeBoxConnector } from "@agent-tools/internal";
import { fields } from "./connect";
import { connection } from "./connection";
import { served } from "./serve";

export const uptimeKuma: HomeBoxConnector = {
  ...served,
  label: "Uptime Kuma",
  about: "whether websites and services are up",
  cardText: "Monitors and uptime.",
  group: "infrastructure",
  abilities: {
    look: ["See what's up and what's down", "See certificates and incidents"],
    change: [
      "Add, change, pause and delete monitors",
      "Plan maintenance",
      "Post incidents on a public status page",
    ],
  },
  runsOn: "home-box",
  access: "ask",
  fields,
  connection,
  api: () => import("./api"),
};
