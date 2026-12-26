import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { act } from "../client";
import { branch, branchToRead } from "./inputs";
import { withSubmitPreview } from "./submit-preview";

const input = z.strictObject({
  draft: z
    .boolean()
    .default(false)
    .describe("Open new pull requests as drafts."),
});

const submit = (draft: boolean, ...extra: string[]) =>
  act(
    ["submit", "--stack", "--no-edit", ...(draft ? ["--draft"] : []), ...extra],
    120,
  );

export const submitStackTool = defineTool({
  name: "graphite_submit_stack",
  description:
    "Push the stack, and open or update its pull requests. Refuses to overwrite a push that isn't here yet.",
  effect: "destructive",
  careful: "Others see it",
  input,
  action: () => "push the stack and open or update its pull requests",
  run: ({ draft }) => submit(draft),
});

export const previewSubmitTool = defineTool({
  name: "graphite_preview_submit",
  description:
    "Say which pull requests graphite_submit_stack would open or update. Pushes nothing.",
  effect: "read",
  input,
  run: ({ draft }) => submit(draft, "--dry-run"),
});

export const submitToTrunkTool = withSubmitPreview(
  defineTool({
    name: "graphite_submit_to_trunk",
    description:
      "Push a branch and its ancestors and submit their pull requests against a named remote trunk.",
    effect: "destructive",
    careful: "Sends to other people",
    input: input.extend({ branch: branchToRead, targetTrunk: branch }),
    action: ({ targetTrunk }) =>
      `push and submit the downstack against remote trunk ${targetTrunk}`,
    run: ({ branch, draft, targetTrunk }) =>
      act(
        [
          "submit",
          "--no-stack",
          "--no-edit",
          "--no-ai",
          `--target-trunk=${targetTrunk}`,
          ...(branch ? [`--branch=${branch}`] : []),
          ...(draft ? ["--draft"] : []),
        ],
        120,
      ),
  }),
  "downstack",
);

const existing = z.strictObject({ branch: branchToRead });

function updateExisting(branch: string | undefined, option: string) {
  return act(
    [
      "submit",
      "--no-stack",
      "--update-only",
      "--no-edit",
      "--no-ai",
      ...(branch ? [`--branch=${branch}`] : []),
      option,
    ],
    120,
  );
}

export const pullRequestTools = [
  defineTool({
    name: "graphite_comment_on_pr",
    description:
      "Submit updates to existing downstack pull requests and post a comment through Graphite.",
    effect: "destructive",
    careful: "Sends to other people",
    privateInputs: ["message"],
    input: existing.extend({ message: z.string().trim().min(1).max(4000) }),
    action: () =>
      "push updates to existing downstack pull requests and post the comment",
    run: ({ branch, message }) =>
      updateExisting(branch, `--comment=${message}`),
  }),
  defineTool({
    name: "graphite_request_reviewers",
    description:
      "Submit updates to existing downstack pull requests and request review from GitHub users.",
    effect: "destructive",
    careful: "Notifies GitHub reviewers",
    input: existing.extend({
      reviewers: z
        .string()
        .trim()
        .max(1000)
        .regex(/^[a-z\d]+(?:-[a-z\d]+)*(?:,[a-z\d]+(?:-[a-z\d]+)*)*$/i)
        .describe("Comma-separated GitHub usernames."),
    }),
    action: () =>
      "push updates to existing downstack pull requests and request review from these users",
    run: ({ branch, reviewers }) =>
      updateExisting(branch, `--reviewers=${reviewers}`),
  }),
  defineTool({
    name: "graphite_request_team_reviewers",
    description:
      "Submit updates to existing downstack pull requests and request review from GitHub teams.",
    effect: "destructive",
    careful: "Notifies GitHub reviewers",
    input: existing.extend({
      teams: z
        .string()
        .trim()
        .max(1000)
        .regex(/^[\w-]+(?:\/[\w.-]+)?(?:,[\w-]+(?:\/[\w.-]+)?)*$/)
        .describe("Comma-separated team slugs or organization/team names."),
    }),
    action: () =>
      "push updates to existing downstack pull requests and request review from these teams",
    run: ({ branch, teams }) =>
      updateExisting(branch, `--team-reviewers=${teams}`),
  }),
  defineTool({
    name: "graphite_rerequest_review",
    description:
      "Submit updates to existing downstack pull requests and request review again from their current reviewers.",
    effect: "destructive",
    careful: "Notifies GitHub reviewers",
    input: existing,
    action: () =>
      "push updates to existing downstack pull requests and request review again",
    run: ({ branch }) => updateExisting(branch, "--rerequest-review"),
  }),
].map((tool) => withSubmitPreview(tool, "downstack"));
