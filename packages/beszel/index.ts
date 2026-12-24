import type { HomeBoxConnector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { isBeszel } from "./session";
import { getContainerTool } from "./tools/get-container";
import { getContainerMetricsTool } from "./tools/get-container-metrics";
import { getDiskHealthTool } from "./tools/get-disk-health";
import { getMetricsTool } from "./tools/get-metrics";
import { getOverviewTool } from "./tools/get-overview";
import { getSystemTool } from "./tools/get-system";
import { listAlertsTool } from "./tools/list-alerts";
import { listContainersTool } from "./tools/list-containers";
import { listSystemsTool } from "./tools/list-systems";

export const beszel: HomeBoxConnector = {
  service: "beszel",
  label: "Beszel",
  about: "servers: CPU, memory, disk and containers",
  cardText: "Server health and alerts.",
  group: "infrastructure",
  abilities: {
    look: ["See CPU, memory and disk use", "See containers", "See alerts"],
    change: [],
  },
  runsOn: "home-box",
  access: "read",
  fields,
  connection,
  find: { addressOn: (host) => `http://${host}:8090`, isAt: isBeszel },
  tools: [
    getOverviewTool,
    listSystemsTool,
    getSystemTool,
    getMetricsTool,
    getDiskHealthTool,
    listContainersTool,
    getContainerTool,
    getContainerMetricsTool,
    listAlertsTool,
  ],
  status: async (context) => checkStatus(await connect(context)),
};
