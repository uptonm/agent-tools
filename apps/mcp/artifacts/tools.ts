import { defineTool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { artifactAudit, artifactSummary, PROVISION_R2 } from "./metadata";
import { checkArtifactTargets, provisionArtifacts } from "./provision";
import { revokeShare, shareArtifact } from "./shares";
import { artifactName, getArtifact, listArtifacts } from "./store";

const LIST = "artifacts_list";
const listInput = z.strictObject({ after: z.string().max(4096).optional() });
const getInput = z.strictObject({ name: artifactName });

export async function artifactAnswer(
  tool: string,
  input: unknown,
  { userId }: { userId: string },
) {
  if (tool === LIST) return listArtifacts(userId, listInput.parse(input).after);
  const { name, text, version } = await getArtifact(
    userId,
    getInput.parse(input).name,
  );
  return { name, text, version };
}

export const artifactTools = [
  defineTool({
    name: LIST,
    description:
      "List private Markdown and HTML artifacts. If next is present, use it as after to continue.",
    input: listInput,
    effect: "read",
    startsOff: true,
    run: (input, context) => artifactAnswer(LIST, input, context),
  }),
  defineTool({
    name: "artifacts_get",
    description:
      "Read the source text and exact version of a private Markdown or HTML artifact.",
    input: getInput,
    effect: "read",
    startsOff: true,
    run: (input, context) => artifactAnswer("artifacts_get", input, context),
  }),
  shareArtifact,
  revokeShare,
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
