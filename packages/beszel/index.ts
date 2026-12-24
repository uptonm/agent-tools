import type { HomeBoxConnector } from "@agent-tools/internal";
import { fields } from "./connect";
import { connection } from "./connection";
import { served } from "./serve";

export const beszel: HomeBoxConnector = {
  ...served,
  label: "Beszel",
  about: "servers: CPU, memory, disk and containers",
  cardText: "Server health and alerts.",
  group: "infrastructure",
  abilities: {
    look: ["See CPU, memory and disk use", "See containers", "See alerts"],
    change: [],
  },
  runsOn: "home-box",
  access: "ask",
  fields,
  connection,
};
