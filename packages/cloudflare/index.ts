import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { createDnsRecordTool } from "./tools/create-dns-record";
import { deleteDnsRecordTool } from "./tools/delete-dns-record";
import { getDnsRecordTool } from "./tools/get-dns-record";
import { getTunnelTool } from "./tools/get-tunnel";
import { getZoneTool } from "./tools/get-zone";
import { listAccessApplicationsTool } from "./tools/list-access-applications";
import { listAccessPoliciesTool } from "./tools/list-access-policies";
import { listAccessServiceTokensTool } from "./tools/list-access-service-tokens";
import { listDnsRecordsTool } from "./tools/list-dns-records";
import { listTunnelsTool } from "./tools/list-tunnels";
import { listZonesTool } from "./tools/list-zones";
import { updateDnsRecordTool } from "./tools/update-dns-record";

export const cloudflare: Connector = {
  service: "cloudflare",
  label: "Cloudflare",
  about: "domains, DNS and tunnels",
  cardText: "DNS, tunnels and access.",
  group: "infrastructure",
  abilities: {
    look: ["See domains and DNS records", "See tunnels and who has access"],
    change: ["Create, change and delete DNS records"],
  },
  runsOn: "hosted",
  access: "ask",
  fields,
  connection,
  tools: [
    listZonesTool,
    getZoneTool,
    listDnsRecordsTool,
    getDnsRecordTool,
    createDnsRecordTool,
    updateDnsRecordTool,
    deleteDnsRecordTool,
    listTunnelsTool,
    getTunnelTool,
    listAccessApplicationsTool,
    listAccessPoliciesTool,
    listAccessServiceTokensTool,
  ],
  status: async (context) => checkStatus(await connect(context)),
};
