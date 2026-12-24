import type { Tool } from "@agent-tools/internal";
import { commentOnPrTool } from "./comment-on-pr";
import { createPrTool } from "./create-pr";
import { mergePrTool } from "./merge-pr";
import { reviewPrTool } from "./review-pr";
import { updatePrTool } from "./update-pr";

export const pullRequestTools: readonly Tool[] = [
  createPrTool,
  updatePrTool,
  commentOnPrTool,
  reviewPrTool,
  mergePrTool,
];
