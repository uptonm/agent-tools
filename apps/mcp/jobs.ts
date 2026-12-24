import { renewSignIns } from "./connect/renew";
import { tidyRequests } from "./db/approvals";
import { tidyMachineRequests } from "./db/machine-requests";

/**
 * What the site does by itself once a day, one after the other. Anybody can
 * start them, so each may only delete what is past its time, or renew what is due.
 */
export const dailyJobs: readonly (() => Promise<unknown>)[] = [
  // Requests are also tidied whenever one is used. This is for when nobody does.
  tidyRequests,
  tidyMachineRequests,
  renewSignIns,
];
