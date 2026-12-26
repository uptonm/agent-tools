import { t3Code } from "@agent-tools/t3-code";
import { t3CodeWorkers } from "@agent-tools/t3-code/workers";
import { toolContext } from "../calls/tool-context";
import type { Workers } from "./workers";

export { MOST_LETTERS as MAX_WORKER_MESSAGE } from "@agent-tools/t3-code/workers";

/** What runs this user's workers. Another one would go in here, and nowhere else. */
export const workersOf = (userId: string): Workers =>
  t3CodeWorkers(toolContext(userId, t3Code));
