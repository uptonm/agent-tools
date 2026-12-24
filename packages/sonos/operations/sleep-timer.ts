import { z } from "zod";
import type { SonosClient } from "../client";
import { readCoordinator } from "./household";
import { formatTime } from "./time";

export async function getSleepTimer(client: SonosClient, room?: string) {
  const coordinator = await readCoordinator(client, room);
  const { RemainingSleepTimerDuration: remaining } = await client.call(
    coordinator,
    "AVTransport",
    "GetRemainingSleepTimerDuration",
    {},
    z.object({ RemainingSleepTimerDuration: z.string() }),
  );
  return { room: coordinator.name, remaining: remaining || null };
}

/** Turns it off with 0 seconds. */
export async function setSleepTimer(
  client: SonosClient,
  room: string,
  seconds: number,
) {
  const coordinator = await readCoordinator(client, room);
  const duration = seconds === 0 ? "" : formatTime(seconds);
  await client.tell(coordinator, "AVTransport", "ConfigureSleepTimer", {
    NewSleepTimerDuration: duration,
  });
  return { room: coordinator.name, remaining: duration || null };
}
