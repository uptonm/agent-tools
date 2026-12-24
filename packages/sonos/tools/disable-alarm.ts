import { z } from "zod";
import { switchAlarm } from "../operations/alarms";
import { defineSonosTool } from "../sonos-tool";
import { alarmId } from "./inputs";

export const disableAlarmTool = defineSonosTool({
  name: "sonos_disable_alarm",
  description:
    "Turn a Sonos alarm off. It won't wake anyone until it's on again. Needs confirm: true.",
  effect: "destructive",
  careful: "Won't wake you",
  input: z.strictObject({ id: alarmId }),
  action: ({ id }) => `turn off alarm ${id}`,
  run: ({ id }, client) => switchAlarm(client, id, false),
});
