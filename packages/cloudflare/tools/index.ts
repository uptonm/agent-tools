import type { Tool } from "@agent-tools/internal";
import { createDnsRecordTool } from "./create-dns-record";
import { deleteDnsRecordTool } from "./delete-dns-record";
import { domainTools } from "./domains";
import { emailTools } from "./email";
import { getDnsRecordTool } from "./get-dns-record";
import { getTunnelTool } from "./get-tunnel";
import { getZoneTool } from "./get-zone";
import { listAccessApplicationsTool } from "./list-access-applications";
import { listAccessPoliciesTool } from "./list-access-policies";
import { listAccessServiceTokensTool } from "./list-access-service-tokens";
import { listDnsRecordsTool } from "./list-dns-records";
import { listTunnelsTool } from "./list-tunnels";
import { listZonesTool } from "./list-zones";
import { protectionTools } from "./protection";
import { siteTools } from "./sites";
import { tunnelRouteTools } from "./tunnel-routes";
import { updateDnsRecordTool } from "./update-dns-record";

export const tools: readonly Tool[] = [
  listZonesTool,
  getZoneTool,
  ...domainTools,
  listDnsRecordsTool,
  getDnsRecordTool,
  createDnsRecordTool,
  updateDnsRecordTool,
  deleteDnsRecordTool,
  ...siteTools,
  listTunnelsTool,
  getTunnelTool,
  ...tunnelRouteTools,
  listAccessApplicationsTool,
  listAccessPoliciesTool,
  listAccessServiceTokensTool,
  ...protectionTools,
  ...emailTools,
];
