import { connect, github, readHead, toProposeIn } from "@agent-tools/github";
import { ToolError } from "@agent-tools/internal";
import { toolContext } from "../calls/tool-context";
import { branchFor, type FilePlace, type Shelf } from "../db/repo-texts";
import { isPathIn } from "./place";
import {
  type ProposalPull,
  type ProposalText,
  proposalClient,
} from "./proposal-github-client";
import type { ProposalComment } from "./proposal-github-comments";
import { openRepo } from "./save";

export type { ProposalPull } from "./proposal-github-client";
export type { ProposalComment } from "./proposal-github-comments";

async function forProposal(
  shelf: Shelf,
  { repoId, path }: FilePlace,
  action: "open" | "review" | "look",
) {
  if (!isPathIn(shelf.folder, path))
    throw new ToolError(
      "invalid_input",
      "That path is outside the specs folder.",
    );
  const repo = await openRepo(shelf, repoId);
  const limits =
    action === "open"
      ? toProposeIn(repoId)
      : {
          only: repoId,
          permissions: {
            contents: "read",
            pull_requests: action === "look" ? "read" : "write",
          },
        };
  const { client, repoFrom } = await connect(
    toolContext(shelf.userId, github),
    limits,
  );
  const [head, installation] = await Promise.all([
    readHead(client, repo.name),
    client.getInstallation(),
  ]);
  return proposalClient(
    client,
    head,
    repoFrom(head.repo),
    installation.app_slug,
  );
}

export async function openProposal(
  shelf: Shelf,
  at: FilePlace,
  input: ProposalText & { reason: string },
): Promise<ProposalPull> {
  return (await forProposal(shelf, at, "open")).open(
    at,
    branchFor(shelf, at, input.reason),
    input,
  );
}

export async function readyProposal(
  shelf: Shelf,
  pull: ProposalPull,
  text: string,
): Promise<void> {
  return (await forProposal(shelf, pull, "review")).ready(pull, text);
}

export async function proposalState(
  shelf: Shelf,
  pull: ProposalPull,
  isIn: (text: string) => boolean,
) {
  return (await forProposal(shelf, pull, "look")).state(pull, isIn);
}

/** The caller serializes retries of the batch and records its receipt before notifying the agent. */
export async function postProposalReview(
  shelf: Shelf,
  pull: ProposalPull,
  drafts: readonly ProposalComment[],
  key: string,
  expectedText: string,
) {
  return (await forProposal(shelf, pull, "review")).review(
    pull,
    drafts,
    key,
    expectedText,
  );
}
