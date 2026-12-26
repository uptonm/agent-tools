import { defineTool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { artifactAudit, artifactSummary, PROVISION_R2 } from "./metadata";
import { checkArtifactTargets, provisionArtifacts } from "./provision";

export const artifactTools = [
  defineTool({
    name: PROVISION_R2,
    title: "Provision artifact storage",
    description:
      "Ask the owner to create an Object Read & Write token for the private agent-tools-artifacts bucket and save it directly as Vercel Secrets for production, preview and development. The response contains variable names and lengths. Requires confirm: true and the owner's approval in Approvals.",
    input: z.strictObject({}),
    effect: "write",
    startsOff: true,
    mostIs: "ask",
    careful: "Creates a credential",
    action: () =>
      "provision the private R2 bucket agent-tools-artifacts for the Vercel project agent-tools",
    async preview(_input, { userId }) {
      await checkArtifactTargets(userId);
      return `Create one Cloudflare R2 Object Read & Write token for ${artifactAudit.bucket}. Save ${artifactSummary} as write-only Secrets in the Vercel project ${artifactAudit.project} for ${artifactAudit.environments}. If a variable already exists, the call refuses.`;
    },
    async run(_input, { userId, calledBy, approvedConnection }) {
      if (
        !calledBy ||
        !("agentId" in calledBy) ||
        approvedConnection === undefined
      ) {
        throw new ToolError(
          "not_allowed",
          "The owner has to approve this agent's call in Approvals.",
        );
      }
      return provisionArtifacts(userId, approvedConnection);
    },
  }),
];
