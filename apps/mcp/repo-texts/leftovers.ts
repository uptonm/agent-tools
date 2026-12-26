import type { Job } from "../clock/job";
import { jobIsDue } from "../clock/tell";
import { listLeftovers, SPECS } from "../db/repo-texts";
import { note } from "../server/note";
import { lookAtSpecs } from "./specs";

/** Longer than a look may take. */
const PATIENCE_MS = 25_000;
const NAME = "settle-specs";

/** Brings `clock` back at its next look. */
export const settleSoon = () => jobIsDue(NAME, new Date());

const settle = (userId: string) => async () => {
  await lookAtSpecs(userId);
};

/**
 * An agent that reads Approvals only brings the copy of the specs up to date.
 * This then takes what no longer fits out of Approvals, unless the owner or a
 * tool of Specs looked before. What fails stays due, or is left to the daily look.
 */
export const settleSpecs: Job = {
  name: NAME,
  isOurs: true,
  async due(now) {
    return (await listLeftovers(SPECS.folder)).length > 0 ? now : null;
  },
  async run() {
    for (const userId of await listLeftovers(SPECS.folder)) {
      await note("what a new spec means for Approvals", settle(userId), {
        patienceMs: PATIENCE_MS,
      });
    }
  },
};
