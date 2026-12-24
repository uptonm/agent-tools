import { z } from "zod";
import { listAlarms } from "../operations/alarms";
import { defineSonosTool } from "../sonos-tool";

export const listAlarmsTool = defineSonosTool({
  name: "sonos_list_alarms",
  description: "List the Sonos alarms of every room.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, client) => listAlarms(client),
});
