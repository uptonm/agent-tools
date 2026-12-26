import { t3Code } from "@agent-tools/t3-code";
import { t3CodeMachines } from "@agent-tools/t3-code/workers";
import { toolContext } from "../calls/tool-context";

/** Worker destinations also appear on Machines when nobody has signed in via the CLI. */
export const workerMachines = (userId: string) =>
  t3CodeMachines(toolContext(userId, t3Code)).catch(() => []);
