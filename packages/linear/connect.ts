import { readFields, type ToolContext } from "@agent-tools/internal";
import { createLinearClient, type LinearClient } from "./client";

export const fields = {
  apiKey: {
    label: "API key",
    kind: "secret",
    required: true,
    help: "In Linear: Settings, Security & access, Personal API keys.",
  },
  defaultTeam: {
    label: "default team",
    kind: "setting",
    required: false,
    help: "A team's key, such as ENG, or its exact name. Reads use it when no team is given.",
  },
} as const;

export interface LinearContext {
  readonly client: LinearClient;
  readonly defaultTeam: string | undefined;
}

export async function connect(context: ToolContext): Promise<LinearContext> {
  const { apiKey, defaultTeam } = await readFields("linear", fields, context);
  return { client: createLinearClient(apiKey), defaultTeam };
}
