import { readFields, type ToolContext } from "@agent-tools/internal";
import { createVercelClient, type VercelClient } from "./client";

export const fields = {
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
  defaultProject: {
    label: "default project",
    kind: "setting",
    required: false,
    help: "A project's name. The status check shows its newest production deployment.",
  },
} as const;

export interface VercelContext {
  readonly client: VercelClient;
  readonly team: string;
  readonly defaultProject: string | undefined;
}

export async function connect(context: ToolContext): Promise<VercelContext> {
  const values = await readFields("vercel", fields, context);
  const { token, team, defaultProject } = values;
  return { client: createVercelClient(token, team), team, defaultProject };
}
