import { defineTool, type Tool } from "@agent-tools/internal";
import { z } from "zod";
import { OUTCOMES } from "../db/activity";
import { listActivity } from "./list";
import { LIST_ACTIVITY } from "./name";

const time = () => z.iso.datetime({ offset: true }).optional();

const listActivityTool = defineTool({
  name: LIST_ACTIVITY,
  title: "See what agents and machines did",
  description:
    "List the calls that the owner's agents and machines made through Agent Tools, newest first: who, which tool, when, and what came of it. outcome is done, failed, waiting (the owner hasn't decided yet), approved (the owner said yes to that request, and the call that then ran is an entry of its own with the same request), or unfinished (a change that still runs, or whose end was never saved, so it may have happened). A request that was denied, ran out of time or was cancelled is failed, and requestStatus says which. error is only a code, and confirmation_required means that the caller only looked at what would change. A change has its input. Of private text and secrets that's only the length, and of text over 1,000 characters the first 100. When the owner approves this call by call, instead of having it on Allow, the names and inputs are left out. The outcome of a waiting or unfinished entry can still change, and since doesn't find it again then: ask for those outcomes without since. Calls are kept for 30 days.",
  effect: "read",
  input: z.strictObject({
    agent: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "Only calls of this agent: its exact name, or its agentId from an earlier answer.",
      ),
    service: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "Only calls of this service's tools, by the first word of their names, such as linear or tasks.",
      ),
    outcome: z
      .enum(OUTCOMES)
      .optional()
      .describe("Only calls that stand there now."),
    since: time().describe(
      "Only calls from this time on, such as 2026-12-25T14:00:00Z. To go on from an earlier answer, use the newest at in it: that entry comes again, with the same id.",
    ),
    before: z
      .uuid()
      .optional()
      .describe(
        "Only calls that come after this one in the list, by its id. When hasMore is true, use the id of the last entry and leave everything else as it was.",
      ),
    limit: z
      .int()
      .min(1)
      .max(200)
      .default(100)
      .describe("How many calls to return at most."),
  }),
  run: (input, context) => listActivity(context, input),
});

/** It only looks. Nothing that an agent does can change what's kept of it. */
export const activityTools: readonly Tool[] = [listActivityTool];
