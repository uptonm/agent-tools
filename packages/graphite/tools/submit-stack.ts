import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { act } from "../client";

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
