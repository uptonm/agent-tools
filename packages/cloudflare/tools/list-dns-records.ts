import { z } from "zod";
import { defineCloudflareTool } from "../cloudflare-tool";
import { listRecords } from "../operations/dns/records";
import { plainName } from "../operations/names";
import { limit, text, zoneRef } from "./inputs";

export const listDnsRecordsTool = defineCloudflareTool({
  name: "cloudflare_list_dns_records",
  description:
    "List a zone's DNS records with their IDs, all of them or those with one name or type.",
  effect: "read",
  input: z.strictObject({
    zone: zoneRef,
    name: text()
      .transform(plainName)
      .optional()
      .describe("Only records with exactly this full name."),
    type: text()
      .toUpperCase()
      .optional()
      .describe("Only records of this type, such as CNAME."),
    limit: limit(100),
  }),
  run: ({ zone, ...filter }, { client }) => listRecords(client, zone, filter),
});
