import { z } from "zod";
import { switchAlarm } from "../operations/alarms";
import { defineSonosTool } from "../sonos-tool";
import { alarmId } from "./inputs";

export const enableAlarmTool = defineSonosTool({
  name: "sonos_enable_alarm",
  description:
    "Turn a Sonos alarm on. It will play out loud at its time. Needs confirm: true.",
  effect: "destructive",
  careful: "Plays out loud later",
  input: z.strictObject({ id: alarmId }),
  action: ({ id }) => `turn on alarm ${id}`,
  run: ({ id }, client) => switchAlarm(client, id, true),
});
