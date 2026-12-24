import { z } from "zod";
import { defineKumaChange } from "../kuma-tool";
import { planMaintenanceDeletion } from "../operations/change-maintenance";

export const deleteMaintenanceTool = defineKumaChange({
  name: "uptime-kuma_delete_maintenance",
  description:
    "Delete maintenance from Uptime Kuma, also while it goes on. Needs confirm: true.",
  effect: "destructive",
  careful: "Deletes",
  input: z.strictObject({
    id: z.int().describe("Its id, from uptime-kuma_list_maintenances."),
  }),
  action: ({ id }) => `delete the maintenance ${id}`,
  plan: planMaintenanceDeletion,
});
