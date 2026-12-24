import { z } from "zod";
import { defineCloudflareTool } from "../cloudflare-tool";
import { getRecord } from "../operations/dns/records";
import { recordId, zoneRef } from "./inputs";

export const getDnsRecordTool = defineCloudflareTool({
  name: "cloudflare_get_dns_record",
  description: "Get one DNS record by its ID.",
  effect: "read",
  input: z.strictObject({ zone: zoneRef, record: recordId }),
  run: ({ zone, record }, { client }) => getRecord(client, zone, record),
});
