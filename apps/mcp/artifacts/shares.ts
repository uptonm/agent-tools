import { randomBytes } from "node:crypto";
import {
  definePlannedTool,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import {
  activeArtifactShare,
  addArtifactShare,
  ownedArtifactShare,
  revokeArtifactShare,
} from "../db/artifact-shares";
import { ownAddress } from "../server/own-address";
import { spelledOut } from "../texts/hidden";
import { artifactName, getArtifact, versionOf } from "./store";
import { REVOKE_ARTIFACT_SHARE, SHARE_ARTIFACT } from "./tool-names";

const tokenInput = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const shareArtifact = definePlannedTool(
  {
    name: SHARE_ARTIFACT,
    input: z.strictObject({
      name: artifactName,
      version: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .describe("Version returned by artifacts_get."),
      minutes: z.int().min(1).max(1440),
    }),
    description:
      "Ask the owner to share one exact artifact version by download link, valid for 1 to 1440 minutes. Anyone with the link can download that version until it expires or is revoked. Needs confirm: true and the owner's approval for each link.",
    startsOff: true,
    mostIs: "ask",
    effect: "write",
    careful: "Shares outside Agent Tools",
    action: ({ name }) => `share artifact ${name}`,
    async plan({ name, version, minutes }, { userId, agentId, approvalId }) {
      const address = ownAddress();
      const artifact = await getArtifact(userId, name);
      if (artifact.version !== version)
        throw new ToolError(
          "invalid_input",
          "The artifact changed. Read its current version and ask again.",
        );
      return {
        description: `Anyone with this link can download ${name} for ${minutes} minutes.\nVersion ${version}\n\n${spelledOut(artifact.text)}`,
        async apply() {
          if (!approvalId)
            throw new ToolError(
              "not_allowed",
              "The owner must approve this share in Approvals.",
            );
          const token = randomBytes(32).toString("base64url");
          const { id, expiresAt } = await addArtifactShare(
            {
              userId,
              agentId,
              name,
              version,
              id: approvalId,
              linkDigest: versionOf(token),
            },
            minutes,
          );
          return {
            shareId: id,
            name,
            version,
            expiresAt: expiresAt.toISOString(),
            url: `${address}/api/artifacts/share/${id}/${token}`,
          };
        },
      };
    },
  },
  async ({ userId, calledBy, execution }: ToolContext) => {
    if (!calledBy || !("agentId" in calledBy) || calledBy.onMachine)
      throw new ToolError("not_allowed", "Use a separately granted MCP agent.");
    return {
      userId,
      agentId: calledBy.agentId,
      approvalId: execution?.approvedRequest,
    };
  },
);

export const revokeShare = definePlannedTool(
  {
    name: REVOKE_ARTIFACT_SHARE,
    description:
      "Revoke a download link that you created. The owner can revoke any link from their artifact store. Keeps the artifact and share history. Needs confirm: true.",
    input: z.strictObject({ shareId: z.uuid() }),
    startsOff: true,
    effect: "destructive",
    careful: "Revokes a download link",
    action: ({ shareId }) => `revoke artifact share ${shareId}`,
    async plan({ shareId }, { userId, agentId }) {
      const share = await ownedArtifactShare(userId, shareId, agentId);
      if (!share) throw new ToolError("not_found", "No such share.");
      return {
        description: `Revoke the download link for ${share.name} at version ${share.version}.`,
        async apply() {
          await revokeArtifactShare(userId, shareId, agentId);
          return { shareId, revoked: true };
        },
      };
    },
  },
  async ({ userId, calledBy }: ToolContext) => {
    if (!calledBy)
      throw new ToolError("not_allowed", "Sign in to revoke a share.");
    return {
      userId,
      agentId: "agentId" in calledBy ? calledBy.agentId : undefined,
    };
  },
);

export async function sharedArtifact(id: string, token: string) {
  if (!z.uuid().safeParse(id).success || !tokenInput.safeParse(token).success)
    return;
  const linkDigest = versionOf(token);
  const share = await activeArtifactShare(id, linkDigest);
  if (!share) return;
  const artifact = await getArtifact(share.userId, share.name);
  if (
    artifact.version === share.version &&
    (await activeArtifactShare(id, linkDigest))
  )
    return artifact;
}
