import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";
import {
  createAppClient,
  createVercelClient,
  credentialOf,
  type Team,
  type VercelClient,
} from "./client";
import {
  type Missing,
  mayChangeAllVariables,
  missingPermissions,
  NOTHING_MISSING,
} from "./permissions";

export const fields = {
  defaultProject: {
    label: "default project",
    kind: "setting",
    required: false,
    help: "A project's name. The status check shows its newest production deployment.",
  },
} as const;

/** What the user enters while this server has no integration at Vercel. */
export const byHand = {
  token: {
    label: "access token",
    kind: "secret",
    required: true,
    help: "At vercel.com/account/tokens. Set its scope to your team, All Projects.",
  },
  team: {
    label: "team",
    kind: "setting",
    required: true,
    help: "The team's slug: the first part of its address, vercel.com/<slug>.",
  },
} as const;

/** What tools get once the user pressed Connect. Nobody is asked for these. */
const connected = {
  installationId: {
    label: "installation",
    kind: "setting",
    required: false,
    help: "Press Connect.",
  },
  teamId: {
    label: "team ID",
    kind: "setting",
    required: false,
    help: "Press Connect.",
  },
  clientId: {
    label: "client ID",
    kind: "setting",
    required: false,
    help: "This server's own.",
  },
  clientSecret: {
    label: "client secret",
    kind: "secret",
    required: false,
    help: "This server's own.",
  },
} as const;

export interface VercelContext {
  readonly client: VercelClient;
  readonly team: Team;
  readonly defaultProject: string | undefined;
  /** What the tools need and the integration doesn't seem to have, by its name on Vercel's pages. */
  findMissing(): Promise<Missing>;
  /**
   * The integration whose environment variables are the only ones that can be
   * changed: this one. Undefined when all of them can.
   */
  findOnlyOwner(): Promise<string | undefined>;
  /** The host names that Agent Tools itself needs. Throws when they aren't known. */
  ownHosts(): Promise<readonly string[]>;
}

const FORBIDDEN =
  "Vercel doesn't let Agent Tools see that. On Vercel, under Integrations, check that it may reach this project, and that it may read deployments, projects, environment variables, domains and the team.";

export async function connect(context: ToolContext): Promise<VercelContext> {
  const { installationId, teamId, defaultProject, ...app } = await readFields(
    "vercel",
    { ...fields, ...connected },
    context,
  );
  const ownHosts = async () => {
    if (context.ownHosts) return context.ownHosts();
    throw new ToolError(
      "internal",
      "Vercel can only be changed through the hosted app, which knows the project that it runs in itself.",
    );
  };
  if (!installationId || !teamId) {
    const { token, team } = await readFields("vercel", byHand, context);
    return {
      client: createVercelClient({
        team: { slug: team },
        token: async () => token,
      }),
      team: { slug: team },
      defaultProject,
      findMissing: async () => NOTHING_MISSING,
      findOnlyOwner: async () => undefined,
      ownHosts,
    };
  }

  const integration = createAppClient(credentialOf(app));
  // Lives for this tool call only.
  let created: ReturnType<typeof integration.createToken> | undefined;
  const createdToken = () => {
    created ??= integration.createToken(installationId);
    return created;
  };
  return {
    client: createVercelClient({
      team: { teamId },
      token: async () => (await createdToken()).access_token,
      whenForbidden: FORBIDDEN,
    }),
    team: { teamId },
    defaultProject,
    async findMissing() {
      const { scope } = await createdToken();
      return missingPermissions(scope ?? "");
    },
    async findOnlyOwner() {
      const { scope } = await createdToken();
      return mayChangeAllVariables(scope ?? "") ? undefined : installationId;
    },
    ownHosts,
  };
}
