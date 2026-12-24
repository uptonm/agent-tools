import { z } from "zod";

/** Whatever the Git provider added, such as `githubCommitSha`. */
export const metaSchema = z.record(z.string(), z.unknown()).optional();

const PROVIDERS = ["github", "gitlab", "bitbucket"];

export function commitOf(meta: z.output<typeof metaSchema>) {
  const read = (name: string) => {
    const value = meta?.[name];
    return typeof value === "string" ? value : null;
  };
  for (const provider of PROVIDERS) {
    const sha = read(`${provider}CommitSha`);
    if (!sha) continue;
    return {
      sha,
      message: read(`${provider}CommitMessage`),
      ref: read(`${provider}CommitRef`),
    };
  }
  return null;
}
