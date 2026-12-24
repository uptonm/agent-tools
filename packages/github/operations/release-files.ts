import { ToolError, type Values } from "@agent-tools/internal";
import { z } from "zod";
import { createAppClient, createGithubClient } from "../client";
import { credentialOf } from "../connection";
import { nameOf, parseRepo, pathOf } from "../refs";

/** Where GitHub keeps the files of releases. */
const STORAGE = "https://release-assets.githubusercontent.com";

const releaseSchema = z.object({
  tag_name: z.string(),
  assets: z.array(
    z.object({
      id: z.int(),
      name: z.string(),
      /** GitHub works this out itself when a file is uploaded. */
      digest: z.string().nullable(),
    }),
  ),
});

/**
 * The newest release of a repo, and a way to hand out its files. It works as
 * the server's own App, with a token for that repo alone that can only read.
 */
export async function readRelease(app: Values, repoName: string) {
  const repo = parseRepo(repoName);
  const credential = credentialOf(app);
  const { id } = await createAppClient(credential).findInstallation(repo);
  const client = createGithubClient(credential, String(id), {
    repositories: [repo.name],
    permissions: { contents: "read" },
  });
  const { tag_name, assets } = await client.get({
    path: `${pathOf(repo)}/releases/latest`,
    what: `release of ${nameOf(repo)}`,
    response: releaseSchema,
  });

  return {
    tag: tag_name,
    /** An address that works without a credential, for a while. Never log it. */
    async addressOf(name: string) {
      const asset = assets.find((each) => each.name === name);
      const sha256 = asset?.digest?.match(/^sha256:([0-9a-f]{64})$/)?.[1];
      if (!asset || !sha256) {
        throw new ToolError("not_found", `${tag_name} has no ${name}.`);
      }
      const url = await client.getRedirect(
        `${pathOf(repo)}/releases/assets/${asset.id}`,
        name,
        "application/octet-stream",
      );
      if (!url || URL.parse(url)?.origin !== STORAGE) {
        throw new ToolError(
          "upstream",
          `GitHub didn't say where ${name} is, or it's somewhere new.`,
        );
      }
      return { url, sha256 };
    },
  };
}
