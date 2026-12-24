import { z } from "zod";
import { defineCloudflareChange } from "../cloudflare-tool";
import { planDeletion } from "../operations/dns/change";
import { recordId, zoneRef } from "./inputs";

export const deleteDnsRecordTool = defineCloudflareChange({
  name: "cloudflare_delete_dns_record",
  description:
    "Delete one DNS record, named by its ID. Refuses to touch a record that Agent Tools itself needs. Without confirm: true, it shows the record that would be deleted.",
  effect: "destructive",
  careful: "Takes an address offline",
  input: z.strictObject({ zone: zoneRef, record: recordId }),
  action: ({ zone, record }) => `delete DNS record ${record} from ${zone}`,
  plan: ({ zone, record }, context) => planDeletion(context, zone, record),
});
