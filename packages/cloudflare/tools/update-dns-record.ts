import { z } from "zod";
import { defineCloudflareChange } from "../cloudflare-tool";
import { planUpdate } from "../operations/dns/change";
import {
  priority,
  proxied,
  recordContent,
  recordId,
  recordName,
  ttl,
  zoneRef,
} from "./inputs";

export const updateDnsRecordTool = defineCloudflareChange({
  name: "cloudflare_update_dns_record",
  description:
    "Change one DNS record, named by its ID. Leaves alone what you don't send. Refuses to touch a record that Agent Tools itself needs. Without confirm: true, it shows the record as it is now and what would change.",
  effect: "destructive",
  careful: "Changes a live address",
  input: z
    .strictObject({
      zone: zoneRef,
      record: recordId,
      name: recordName.optional(),
      content: recordContent.optional(),
      proxied,
      ttl,
      priority,
      comment: z
        .string()
        .trim()
        .optional()
        .describe("A note that only you see. Empty removes it."),
    })
    .refine(
      ({ zone: _, record: __, ...changes }) =>
        Object.values(changes).some((value) => value !== undefined),
      "Nothing to change. Send a name, content, proxied, ttl, priority or comment.",
    ),
  privateInputs: ["comment"],
  action: ({ zone, record }) => `change DNS record ${record} in ${zone}`,
  plan: ({ zone, record, ...changes }, context) =>
    planUpdate(context, zone, record, changes),
});
