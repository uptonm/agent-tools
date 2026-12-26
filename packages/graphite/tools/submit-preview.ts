import type { Tool } from "@agent-tools/internal";
import { submitPreview } from "../operations/submit-preview";
import { branchToRead } from "./inputs";

type Scope = "stack" | "downstack";

export function submitTargetArgs(targetTrunk: string | undefined) {
  return targetTrunk ? [`--target-trunk=${targetTrunk}`] : [];
}

export function withSubmitPreview(
  tool: Tool,
  scope: Scope | ((input: Record<string, unknown>) => Scope),
): Tool {
  return {
    ...tool,
    async localChangePreview(raw) {
      tool.check(raw);
      const input = tool.clean(raw);
      const { branch, targetTrunk, preview } = await submitPreview(
        branchToRead.parse(input.branch),
        typeof scope === "function" ? scope(input) : scope,
        branchToRead.parse(input.targetTrunk),
      );
      return { preview, input: { ...input, branch, targetTrunk } };
    },
  };
}
