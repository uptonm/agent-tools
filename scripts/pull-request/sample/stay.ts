// First, because the tests' cases take the time when they're loaded.
import "./clock";

import { IDLE_EXIT, IDLE_MINUTES, idleAfter, openDoor } from "./door";
import { startSample } from "./start";
import { STATES } from "./states";

/** Runs one version until it's ended, and prints what didn't work once it's ready: bun stay.ts <its folder> <socket> <state> [live] */
const [repo = "", socket = "", wanted, mode] = process.argv.slice(2);

const sample = await startSample(repo, mode === "live");
for (const state of STATES) {
  await sample.states[state]();
  if (state === wanted) break;
}
const visit =
  mode === "live"
    ? idleAfter(IDLE_MINUTES * 60_000, () => process.exit(IDLE_EXIT))
    : undefined;
openDoor(sample, socket, visit);
console.log(JSON.stringify(sample.problems));
