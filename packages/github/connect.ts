import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";
import {
  createGithubClient,
  type GithubClient,
  type Permissions,
} from "./client";
import { parseRepo, type Repo } from "./refs";
import { RepoIsOff, readReposOn } from "./repos-on";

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
  /** The IDs of the repos that the user switched on. The hosted app reads them for each call. */
  reposOn: {
    label: "repos",
    kind: "setting",
    required: false,
    help: "Switch them on.",
  },
} as const;

/** Under which name the tools get the repos that are on. */
export const REPOS_ON: keyof typeof connectionFields = "reposOn";

export interface GithubContext {
  readonly client: GithubClient;
  /** The repo that was asked for, or else the default one. */
  repoFrom(asked: string | undefined): Repo;
}

/** For a change that needs less than the App may do. */
export interface Limits {
  readonly permissions: Permissions;
  /** The ID of the one repo that it's about. Its name may lead to another one by now. */
  readonly only?: number;
}

/** With "look", the client can only read, whatever the App may do. With other limits, it can only do that. */
export async function connect(
  context: ToolContext,
  limits?: "look" | Limits,
): Promise<GithubContext> {
  const { defaultRepo, installationId, reposOn, ...credential } =
    await readFields(
      "github",
      { ...fields, ...appFields, ...connectionFields },
      context,
    );
  const all = readReposOn(reposOn);
  const { only, permissions } =
    limits === "look" || !limits
      ? { only: undefined, permissions: limits }
      : limits;
  if (only !== undefined && !all.includes(only)) {
    throw new RepoIsOff(
      "This repo isn't switched on for Agent Tools. The owner does that on the Connectors page, under GitHub.",
    );
  }
  return {
    client: createGithubClient(credential, installationId, {
      reposOn: only === undefined ? all : [only],
      limits: permissions,
      defaultRepo,
    }),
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
