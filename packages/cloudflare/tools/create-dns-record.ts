import { z } from "zod";
import { definePreviewedTool } from "../cloudflare-tool";
import { planCreation } from "../operations/dns/change";
import {
  editableType,
  priority,
  proxied,
  recordContent,
  recordName,
  text,
  ttl,
  zoneRef,
} from "./inputs";

export const createDnsRecordTool = definePreviewedTool({
  name: "cloudflare_create_dns_record",
  description:
    "Create a DNS record. Refuses one that would clash with another record, or change an address that Agent Tools itself needs. Without confirm: true, it shows what it would create, and whether that takes the name over from a wildcard.",
  // It can take a name over from a wildcard record.
  effect: "destructive",
  alwaysAsks: true,
  input: z.strictObject({
    zone: zoneRef,
    type: editableType,
    name: recordName,
    content: recordContent,
    proxied,
    ttl,
    priority,
    comment: text().optional().describe("A note that only you see."),
  }),
  privateInputs: ["comment"],
  action: ({ type, name }) => `create a DNS record of type ${type} for ${name}`,
  preview: async (input, context) =>
    (await planCreation(context, input)).description,
  run: async (input, context) => (await planCreation(context, input)).apply(),
});
