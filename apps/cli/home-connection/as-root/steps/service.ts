import { stat } from "node:fs/promises";
import { ToolError } from "@agent-tools/internal";
import { findListener } from "../../look/port";
import { findService } from "../../look/present";
import { CLI_FILE, commandFor, PORT, UNIT_FILE } from "../../names";
import { runSystem } from "../../system-program";
import { UNIT, UNIT_NAME } from "../../unit";
import { makeFile } from "../notes";
import { getAccount } from "./user";

const SYSTEMCTL = "/usr/bin/systemctl";
/** `serve` takes a few seconds to start, and more on a small machine. */
const START_MS = 60_000;
/** It ends its running calls first. Longer than it allows itself for that. */
const RESTART_MS = 90_000;

async function isTrueWithin(
  ms: number,
  check: () => Promise<boolean>,
): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > deadline) return false;
    await Bun.sleep(1_000);
  }
  return true;
}

export async function makeUnit(): Promise<string> {
  await makeFile(UNIT_FILE, UNIT);
  await runSystem(SYSTEMCTL, ["daemon-reload"]);
  return "The service";
}

/** Starts it now and with the machine. Restarts it if it runs already, so that it uses the sign-in that's there now. */
export async function startService(): Promise<string> {
  const { uid } = await getAccount();
  await runSystem(SYSTEMCTL, ["enable", "--quiet", UNIT_NAME]);
  await runSystem(SYSTEMCTL, ["restart", UNIT_NAME]);
  const isListening = await isTrueWithin(
    START_MS,
    async () => (await findListener()) === uid,
  );
  if (!isListening) {
    throw new ToolError(
      "internal",
      `It doesn't listen on port ${PORT}. To see why, run: ${commandFor("logs")}`,
    );
  }
  return "The service runs";
}

/** Whether the service runs the file that's there now, and not one that was replaced. */
async function runsNewFile(): Promise<boolean> {
  const { pid } = await findService();
  const [running, file] = await Promise.all(
    [`/proc/${pid}/exe`, CLI_FILE].map((path) => stat(path).catch(() => null)),
  );
  return !!running && running.ino === file?.ino && running.dev === file.dev;
}

/** `serve` notices an upgrade by itself, and finishes its calls. One that's too old to notice is restarted. */
export async function awaitUpgradedService(): Promise<string> {
  if (!(await findService()).isActive) {
    return `The service isn't running. To start it: ${commandFor("install")}`;
  }
  if (!(await isTrueWithin(RESTART_MS, runsNewFile))) {
    await runSystem(SYSTEMCTL, ["restart", UNIT_NAME]);
  }
  return startedAgain();
}

async function startedAgain(): Promise<string> {
  const { uid } = await getAccount();
  if (
    await isTrueWithin(START_MS, async () => (await findListener()) === uid)
  ) {
    return "The service runs the new version";
  }
  throw new ToolError(
    "internal",
    `The new version doesn't listen on port ${PORT}. To see why, run: ${commandFor("logs")}`,
  );
}
