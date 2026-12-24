import { z } from "zod";
import { getAlarm } from "../operations/alarms";
import { defineSonosTool } from "../sonos-tool";
import { alarmId } from "./inputs";

export const getAlarmTool = defineSonosTool({
  name: "sonos_get_alarm",
  description: "Get one Sonos alarm.",
  effect: "read",
  input: z.strictObject({ id: alarmId }),
  run: ({ id }, client) => getAlarm(client, id),
});
