import { defineTool, type ToolContext, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { connectionVersion } from "../approvals/connection-version";
import { findRun } from "../db/queue";
import { SPECS } from "../db/repo-texts";
import { digestOf } from "../db/sealed-values";
import {
  findSpecPull,
  listSpecReviews,
  requireSpecPullStorage,
} from "../db/spec-pulls";
import {
  applyChange,
  checkChange,
  checkResult,
  placeOf,
  readingOf,
} from "../suggestions/change";
import { readPlace } from "./place";
import { openProposal } from "./proposal-github";
import { openFile } from "./save";
import { specs, specsOf } from "./specs";

const input = z.strictObject({
  spec: z
    .string()
    .min(1)
    .max(1100)
    .describe(
      "Repository ID and spec path, such as 1234/docs/specs/backups.md.",
    ),
  before: z
    .string()
    .min(1)
    .max(20000)
    .optional()
    .describe(
      "The exact paragraph, list item or table row to change. Omit only for a new spec.",
    ),
  after: z
    .string()
    .max(20000)
    .describe(
      "Replacement Markdown. Leave empty to remove the paragraph. For a new spec give the entire file.",
    ),
  section: z
    .string()
    .max(1000)
    .optional()
    .describe("The existing section when the paragraph occurs more than once."),
  why: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .describe("Why this change is needed. The owner sees this in Agent Tools."),
  run: z
    .uuid()
    .optional()
    .describe(
      "Queue workers only. Your active, already claimed run ID, for delivery of review links.",
    ),
});

function caller({ userId, calledBy }: ToolContext) {
  if (!calledBy || !("agentId" in calledBy))
    throw new ToolError(
      "not_allowed",
      "Only an agent can use its own spec proposals.",
    );
  return { userId, agentId: calledBy.agentId };
}

async function prepare(
  { spec, run, ...change }: z.output<typeof input>,
  context: ToolContext,
) {
  const agent = caller(context);
  const at = readPlace(spec, SPECS.folder);
  if (!at)
    throw new ToolError(
      "invalid_input",
      "Use the numeric repository ID and a Markdown path under docs/specs.",
    );
  if (run) {
    const found =
      context.calledBy &&
      "agentId" in context.calledBy &&
      context.calledBy.onMachine
        ? await findRun(agent.userId, run, agent.agentId)
        : undefined;
    if (
      !found?.workerRun ||
      found.endedAt !== null ||
      found.agentId !== agent.agentId ||
      (found.state !== "works" && found.state !== "asks")
    )
      throw new ToolError(
        "not_allowed",
        "This agent does not have that active worker run.",
      );
  }
  await requireSpecPullStorage();
  const shelf = specsOf(agent.userId);
  const { repo, commit, copy } = await openFile(shelf, at);
  // Never carry unreviewed words from GitHub into a new proposal, or let
  // guessed paragraphs reveal anything about a pending change.
  if (
    copy &&
    (copy.blob !== copy.approvedBlob || !copy.blob || copy.text === undefined)
  )
    throw new ToolError(
      "not_allowed",
      "The source needs the owner's review before a new proposal.",
    );
  const reading = readingOf(copy?.text);
  const checked = checkChange(reading, spec, change);
  const spot = placeOf(reading, checked);
  if (!spot)
    throw new ToolError("invalid_input", "Read the approved paragraph again.");
  const text = applyChange(reading, spot, checked);
  checkResult(reading, text);
  return { agent, at, shelf, commit, repo, source: copy?.text, text };
}

export const proposeChange = defineTool({
  name: "specs_propose_change",
  title: "Open a draft pull request for a spec",
  startsOff: true,
  mostIs: "ask",
  effect: "write",
  careful: "Publishes to GitHub",
  description:
    "Propose one paragraph change or a new spec. Requires confirm: true. The owner approves opening a draft PR on GitHub first. A separate review decides whether to mark it ready. Nothing is merged automatically. Use specs_get_proposal with the returned proposal ID to check for reviews.",
  input,
  privateInputs: ["spec", "before", "after", "section", "why", "run"],
  action: () => "open a draft pull request for the proposed spec change",
  async preview(values, context) {
    const { repo, commit, at } = await prepare(values, context);
    return [
      `Open a draft pull request in ${repo.name} for ${at.path} at ${commit}.`,
      "The Markdown becomes visible on GitHub and may start checks. Your decision on the change itself comes separately. This does not merge it.",
    ].join("\n");
  },
  async run({ spec, run, ...change }, context) {
    if (
      !context.approvedConnection ||
      context.approvedConnection !==
        (await connectionVersion(context.userId, "specs"))
    )
      throw new ToolError(
        "not_allowed",
        "The owner must approve publishing this draft with the current GitHub connection.",
      );
    const { agent, at, shelf, commit, source, text } = await prepare(
      { spec, run, ...change },
      context,
    );
    const reason = digestOf(
      "spec proposal",
      agent.userId,
      agent.agentId,
      run ?? null,
      spec,
      commit,
      text,
      change.why,
    );
    const pull = await openProposal(shelf, at, {
      reason,
      onto: commit,
      before: source,
      text,
    });
    // GitHub and our database cannot commit together. Keep the draft intact
    // and identify it if recording the choice failed or its reply was lost.
    const result = await specs
      .suggest(agent, spec, change, {
        ...pull,
        ...(run && { runId: run }),
      })
      .catch((error: unknown) => {
        const why = error instanceof ToolError ? ` ${error.message}` : "";
        throw new ToolError(
          "upstream",
          `GitHub draft #${pull.number} exists, but its link to Specs could not be confirmed.${why} Check both before retrying.`,
        );
      });
    return {
      proposal: result.id,
      status: result.status,
      pullRequest: pull.url,
    };
  },
});

export const getProposal = defineTool({
  name: "specs_get_proposal",
  title: "Check its own spec proposal and review links",
  description:
    "Check the status of your own spec proposal and get links to feedback posted by the owner. Only the submitting agent can retrieve it.",
  effect: "read",
  startsOff: true,
  input: z.strictObject({
    proposal: z
      .uuid()
      .describe("Your proposal ID returned by specs_propose_change."),
  }),
  async run({ proposal }, context) {
    const { userId, agentId } = caller(context);
    const pull = await findSpecPull(userId, proposal);
    if (!pull || pull.agentId !== agentId)
      throw new ToolError("not_found", "You have no such proposal.");
    const reviews = await listSpecReviews(userId, agentId, proposal);
    return { proposal, status: pull.status, pullRequest: pull.url, reviews };
  },
});
