import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";
import { createGithubClient, type GithubClient } from "./client";
import { parseRepo, type Repo } from "./refs";

export const fields = {
  appId: {
    label: "App ID",
    kind: "setting",
    required: true,
    help: "A number on the App's settings page on GitHub.",
  },
  privateKey: {
    label: "private key",
    kind: "secret",
    required: true,
    help: "The .pem file GitHub gives you under Credentials, Key pairs.",
  },
  defaultRepo: {
    label: "default repo",
    kind: "setting",
    required: false,
    help: "As owner/name. Tools use it when no repo is given.",
  },
} as const;

export interface GithubContext {
  readonly client: GithubClient;
  /** The repo that was asked for, or else the default one. */
  repoFrom(asked: string | undefined): Repo;
}

export async function connect(context: ToolContext): Promise<GithubContext> {
  const { defaultRepo, ...credential } = await readFields(
    "github",
    fields,
    context,
  );
  return {
    client: createGithubClient(credential),
    repoFrom(asked) {
      const repo = asked ?? defaultRepo;
      if (repo) return parseRepo(repo);
      throw new ToolError(
        "invalid_input",
        "Say which repo, as owner/name, or set a default one on the Connectors page.",
      );
    },
  };
}
