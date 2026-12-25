// First, because the tests' cases take the time when they're loaded.
import "./clock";

import { openDoor } from "./door";
import { startSample } from "./start";
import { STATES } from "./states";

/** Runs one version until it's ended, and prints what didn't work once it's ready: bun stay.ts <its folder> <socket> <state> [live] */
const [repo = "", socket = "", wanted, mode] = process.argv.slice(2);

const sample = await startSample(repo, mode === "live");
for (const state of STATES) {
  await sample.states[state]();
  if (state === wanted) break;
}
openDoor(sample, socket);
console.log(JSON.stringify(sample.problems));
