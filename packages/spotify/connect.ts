import { readFields, type ToolContext } from "@agent-tools/internal";
import { createSpotifyClient, type SpotifyClient } from "./client";

export const fields = {
  clientId: {
    label: "client ID",
    kind: "setting",
    required: true,
    help: "At developer.spotify.com/dashboard: your app, Settings.",
  },
  clientSecret: {
    label: "client secret",
    kind: "secret",
    required: true,
    help: "On the same page, under View client secret.",
  },
} as const;

export interface SpotifyContext {
  readonly client: SpotifyClient;
}

export async function connect(context: ToolContext): Promise<SpotifyContext> {
  const values = await readFields("spotify", fields, context);
  return { client: createSpotifyClient(values.clientId, values.clientSecret) };
}
