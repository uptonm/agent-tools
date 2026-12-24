import type { KumaSettings } from "../client";
import { readBoard } from "./board";
import { summarize } from "./monitors";

/** Which way Uptime Kuma is read, and how its monitors are. */
export async function checkStatus(settings: KumaSettings) {
  const { monitors, worst } = summarize(await readBoard(settings));
  return {
    access:
      settings.mode === "signed-in"
        ? `signed in as ${settings.username}`
        : `status page ${settings.slug}`,
    monitors: String(monitors.total),
    down: String(monitors.down),
    worst,
  };
}
