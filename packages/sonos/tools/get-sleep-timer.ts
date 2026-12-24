import { z } from "zod";
import { getSleepTimer } from "../operations/sleep-timer";
import { defineSonosTool } from "../sonos-tool";
import { optionalRoom } from "./inputs";

export const getSleepTimerTool = defineSonosTool({
  name: "sonos_get_sleep_timer",
  description:
    "See how long until a Sonos group goes silent, if a sleep timer is set.",
  effect: "read",
  input: z.strictObject({ room: optionalRoom }),
  run: ({ room }, client) => getSleepTimer(client, room),
});
