import { z } from "zod";

/** Both kinds of check: runs from Actions and Apps, and statuses from older services. */
export const CHECK_FIELDS = `
  __typename
  ... on CheckRun {
    name status conclusion startedAt detailsUrl
    checkSuite { workflowRun { event workflow { name } } }
  }
  ... on StatusContext { context state targetUrl createdAt }
`;

export const checkSchema = z.discriminatedUnion("__typename", [
  z
    .object({
      __typename: z.literal("CheckRun"),
      name: z.string(),
      status: z.string(),
      conclusion: z.string().nullable(),
      startedAt: z.string().nullable(),
      detailsUrl: z.string().nullable(),
      checkSuite: z.object({
        workflowRun: z
          .object({
            event: z.string(),
            workflow: z.object({ name: z.string() }),
          })
          .nullable(),
      }),
    })
    .transform(({ checkSuite: { workflowRun }, ...run }) => ({
      name: run.name,
      workflow: workflowRun?.workflow.name ?? null,
      event: workflowRun?.event ?? null,
      state: run.status === "COMPLETED" ? (run.conclusion ?? "") : run.status,
      at: run.startedAt ?? "",
      url: run.detailsUrl,
    })),
  z
    .object({
      __typename: z.literal("StatusContext"),
      context: z.string(),
      state: z.string(),
      targetUrl: z.string().nullable(),
      createdAt: z.string(),
    })
    .transform((status) => ({
      name: status.context,
      workflow: null,
      event: null,
      state: status.state,
      at: status.createdAt,
      url: status.targetUrl,
    })),
]);

/** A commit's checks, a page of them. Null when it has none at all. */
export const rollupSchema = z
  .object({
    contexts: z.object({
      nodes: z.array(checkSchema),
      pageInfo: z.object({
        hasNextPage: z.boolean(),
        endCursor: z.string().nullable(),
      }),
    }),
  })
  .nullable();

type Check = z.output<typeof checkSchema>;
type Outcome = "pass" | "fail" | "pending" | "skipped" | "cancelled";

/** Anything else, such as QUEUED or EXPECTED, is still pending. */
const OUTCOMES: Record<string, Outcome> = {
  SUCCESS: "pass",
  FAILURE: "fail",
  ERROR: "fail",
  TIMED_OUT: "fail",
  ACTION_REQUIRED: "fail",
  STARTUP_FAILURE: "fail",
  SKIPPED: "skipped",
  NEUTRAL: "skipped",
  CANCELLED: "cancelled",
};

/** GitHub also lists attempts that were run again since. Only the newest one counts. */
function newestOfEach(checks: Check[]): Check[] {
  const newest = new Map<string, Check>();
  for (const check of checks) {
    const id = JSON.stringify([check.name, check.workflow, check.event]);
    const known = newest.get(id);
    if (!known || check.at >= known.at) newest.set(id, check);
  }
  return [...newest.values()];
}

export function summarizeChecks(all: Check[]) {
  const checks = newestOfEach(all).map((check) => ({
    ...check,
    outcome: OUTCOMES[check.state] ?? "pending",
  }));
  const count = (outcome: Outcome) =>
    checks.filter((check) => check.outcome === outcome).length;
  return {
    total: checks.length,
    pass: count("pass"),
    fail: count("fail"),
    pending: count("pending"),
    skipped: count("skipped"),
    cancelled: count("cancelled"),
    failing: checks
      .filter(({ outcome }) => outcome === "fail")
      .map(({ name, workflow, url }) => ({ name, workflow, url })),
  };
}
