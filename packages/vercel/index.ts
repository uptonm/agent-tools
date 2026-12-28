import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { checkStatus, inspectPermissions } from "./operations/status";
import { tools } from "./tools";

export const vercel: Connector = {
  service: "vercel",
  label: "Vercel",
  about: "websites, deployments and their domains",
  cardText: "Projects, deploys and logs.",
  group: "infrastructure",
  abilities: {
    look: ["See projects and domains", "See deployments and why one failed"],
    change: [
      "Take a deployment live, or go back to an earlier one",
      "Set up projects and their domains",
      "Set environment variables, without ever showing them",
    ],
  },
  runsOn: "hosted",
  access: "ask",
  fields,
  connection,
  api: () => import("./api"),
  tools,
  status: async (context) => checkStatus(await connect(context)),
  inspect: async (context) => inspectPermissions(await connect(context)),
};
