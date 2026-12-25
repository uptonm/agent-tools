import { daily } from "./clock/daily";
import type { Job } from "./clock/job";
import { renewSignIns } from "./connect/renew";
import { tidyRequests } from "./db/approvals";
import { tidyDecisions } from "./db/decisions";
import { tidyMachineRequests } from "./db/machine-requests";
import { tidySuggestions } from "./db/suggestions";
import { nextTime, runDue } from "./decisions/carry-out";
import { lookAtAll } from "./repo-texts/daily";
import { specs } from "./repo-texts/specs";
import { endQuiet, nextQuiet, QUIET_TASKS } from "./work/quiet";

/**
 * What the site does by itself, each when it's due: `clock` runs them. Anybody
 * can make it look, so each may only delete what is past its time, or do what
 * is due. A part of the site that has something with a time adds its entry
 * here, and `clock` never knows which part that is. No two have the same name.
 */
export const jobs: readonly Job[] = [
  // Requests are also tidied whenever one is used. This is for when nobody does.
  daily("tidy-requests", tidyRequests),
  daily("tidy-machine-requests", () => tidyMachineRequests()),
  daily("renew-sign-ins", renewSignIns),
  daily("tidy-decisions", tidyDecisions),
  daily("tidy-suggestions", tidySuggestions),
  daily("look-at-repos", lookAtAll),
  { name: "decisions", due: nextTime, run: runDue },
  // Saves what agents on Allow have changed in specs, 30 in an hour.
  specs.job,
  // Takes a task back from a holder that went quiet for 30 minutes.
  { name: QUIET_TASKS, due: nextQuiet, run: endQuiet },
];
