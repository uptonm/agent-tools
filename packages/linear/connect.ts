import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";
import { createLinearClient, type LinearClient } from "./client";

export const fields = {
  defaultTeam: {
    label: "default team",
    kind: "setting",
    required: false,
    help: "A team's key, such as ENG, or its exact name. Reads use it when no team is given.",
  },
} as const;

/** Tools get one of these. Nobody is asked for them. */
const keyFields = {
  accessToken: {
    label: "sign-in",
    kind: "secret",
    required: false,
    help: "Press Connect.",
  },
  /** From before the Connect button. */
  apiKey: {
    label: "API key",
    kind: "secret",
    required: false,
    help: "Press Connect instead.",
  },
} as const;

export interface LinearContext {
  readonly client: LinearClient;
  readonly defaultTeam: string | undefined;
  /** The ID that a new issue has to get. Undefined when Linear picks it. */
  readonly newId: string | undefined;
}

export async function connect(context: ToolContext): Promise<LinearContext> {
  const { accessToken, apiKey, defaultTeam } = await readFields(
    "linear",
    { ...fields, ...keyFields },
    context,
  );
  // Linear takes a personal API key as it is.
  const authorization = accessToken ? `Bearer ${accessToken}` : apiKey;
  if (!authorization) {
    throw new ToolError(
      "missing_key",
      "Linear isn't connected. Connect it on the Connectors page.",
    );
  }
  return {
    client: createLinearClient(authorization),
    defaultTeam,
    newId: context.newId,
  };
}
