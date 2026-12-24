import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";
import {
  createGithubClient,
  type GithubClient,
  type TokenLimits,
} from "./client";
import { parseRepo, type Repo } from "./refs";

export const fields = {
  defaultRepo: {
    label: "default repo",
    kind: "setting",
    required: false,
    help: "As owner/name. Tools use it when no repo is given.",
  },
} as const;

/** The server's GitHub App. */
export const appFields = {
  appId: {
    label: "App ID",
    kind: "setting",
    required: true,
    help: "A number.",
  },
  privateKey: {
    label: "private key",
    kind: "secret",
    required: true,
    help: "The whole .pem file.",
  },
} as const;

/** Where the user installed the App. The Connect button finds it. */
const connectionFields = {
  installationId: {
    label: "installation",
    kind: "setting",
    required: true,
    help: "Press Connect.",
  },
} as const;

export interface GithubContext {
  readonly client: GithubClient;
  /** The repo that was asked for, or else the default one. */
  repoFrom(asked: string | undefined): Repo;
}

/** With "look", the client can only read, whatever the App may do. With other limits, it can only do that. */
export async function connect(
  context: ToolContext,
  limits?: "look" | TokenLimits,
): Promise<GithubContext> {
  const { defaultRepo, installationId, ...credential } = await readFields(
    "github",
    { ...fields, ...appFields, ...connectionFields },
    context,
  );
  return {
    client: createGithubClient(credential, installationId, limits),
    repoFrom(asked) {
      const repo = asked ?? defaultRepo;
      if (repo) return parseRepo(repo);
      throw new ToolError(
        "invalid_input",
        "Say which repo, as owner/name, or set a default one on the Connectors page. github_list_repos shows which ones there are.",
      );
    },
  };
}
