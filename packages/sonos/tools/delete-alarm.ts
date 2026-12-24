import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { planAlarmDeletion } from "../operations/alarms";
import { definePreviewedTool } from "../sonos-tool";
import { alarmId } from "./inputs";

export const deleteAlarmTool = definePreviewedTool({
  name: "sonos_delete_alarm",
  description:
    "Delete a Sonos alarm. To keep it for later, use sonos_disable_alarm. Needs confirm: true.",
  effect: "destructive",
  careful: "Deletes",
  input: z.strictObject({ id: alarmId }),
  action: ({ id }) => `delete alarm ${id}`,
  ...planned(planAlarmDeletion),
});
