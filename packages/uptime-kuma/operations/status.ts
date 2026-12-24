import { type KumaSettings, userOf } from "../client";
import { readBoard } from "./board";
import { summarize } from "./monitors";

/** Which way Uptime Kuma is read, and how its monitors are. */
export async function checkStatus(settings: KumaSettings) {
  const { monitors, worst } = summarize(await readBoard(settings));
  return {
    monitors: String(monitors.total),
    down: String(monitors.down),
    worst,
    access:
      settings.mode === "signed-in"
        ? `signed in as ${userOf(settings.login) ?? "a user"}`
        : `status page ${settings.slug}`,
  };
}
