import type { Tool } from "@agent-tools/internal";
import { submitPreview } from "../operations/submit-preview";
import { branchToRead } from "./inputs";

export function withSubmitPreview(
  tool: Tool,
  scope: "stack" | "downstack",
): Tool {
  return {
    ...tool,
    async localChangePreview(raw) {
      tool.check(raw);
      const input = tool.clean(raw);
      const { branch, preview } = await submitPreview(
        branchToRead.parse(input.branch),
        scope,
        branchToRead.parse(input.targetTrunk),
      );
      return { preview, input: { ...input, branch } };
    },
  };
}
