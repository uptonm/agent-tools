import { artifactCleanup } from "./artifacts/cleanup";
import { daily } from "./clock/daily";
import type { Job } from "./clock/job";
import { renewSignIns } from "./connect/renew";
import { tidyRequests } from "./db/approvals";
import { tidyApprovalAnswers, tidyDecisions } from "./db/decisions";
import { tidyDrains } from "./db/drains";
import { tidyMachineRequests } from "./db/machine-requests";
import { tidySuggestions } from "./db/suggestions";
import { nextTime, runDue } from "./decisions/carry-out";
import { homeBoxHealthJob } from "./home-box/health";
import { tidyOwnerMessages } from "./messages/send";
import { dailyLook, queueJob } from "./queue/look";
import { lookAtAll } from "./repo-texts/daily";
import { settleSpecs } from "./repo-texts/leftovers";
import { lookAtAllRules } from "./rules/rules";

/** Our own clean-up, once a day. Nobody asked for it, so it can wait. */
const cleanUp = (name: string, run: () => Promise<unknown>): Job => ({
  ...daily(name, run),
  isOurs: true,
});

/**
 * What the site does by itself, each when it's due: `clock` runs them. Anybody
 * can make it look, so each may only delete what is past its time, or do what
 * is due. A part of the site that has something with a time adds its entry
 * here, and `clock` never knows which part that is. No two have the same name.
 * Whatever isn't a clean-up is the owner's, and no count holds it back.
 */
export const jobs: readonly Job[] = [
  artifactCleanup,
  homeBoxHealthJob,
  // Requests are also tidied whenever one is used. This is for when nobody does.
  cleanUp("tidy-drains", tidyDrains),
  cleanUp("tidy-requests", tidyRequests),
  cleanUp("tidy-approval-answers", tidyApprovalAnswers),
  cleanUp("tidy-machine-requests", () => tidyMachineRequests()),
  daily("renew-sign-ins", renewSignIns),
  cleanUp("tidy-decisions", tidyDecisions),
  cleanUp("tidy-suggestions", tidySuggestions),
  cleanUp("tidy-messages", tidyOwnerMessages),
  daily("look-at-repos", lookAtAll),
  daily("look-at-rules", lookAtAllRules),
  settleSpecs,
  { name: "decisions", due: nextTime, run: runDue },
  // Looks how each worker is doing, and starts the next task.
  queueJob,
  dailyLook,
];
