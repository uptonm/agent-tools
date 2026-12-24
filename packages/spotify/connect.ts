import { readFields, type ToolContext } from "@agent-tools/internal";
import {
  createSpotifyAppClient,
  createSpotifyClient,
  type SpotifyClient,
} from "./client";

/** The server's Spotify app. */
export const appFields = {
  clientId: {
    label: "client ID",
    kind: "setting",
    required: true,
    help: "In the app's settings.",
  },
  clientSecret: {
    label: "client secret",
    kind: "secret",
    required: true,
    help: "On the same page, under View client secret.",
  },
} as const;

/** What tools get once the user signed in with the Connect button. */
const connectionFields = {
  accessToken: {
    label: "sign-in",
    kind: "secret",
    required: false,
    help: "Press Connect.",
  },
} as const;

export interface SpotifyContext {
  readonly client: SpotifyClient;
  /** False for the app itself, which only sees the public catalog. */
  readonly isUser: boolean;
}

export async function connect(context: ToolContext): Promise<SpotifyContext> {
  const { accessToken } = await readFields(
    "spotify",
    connectionFields,
    context,
  );
  if (accessToken) {
    return { client: createSpotifyClient(accessToken), isUser: true };
  }
  // Saved before there was a Connect button. Goes away with `oldFields`.
  const app = await readFields("spotify", appFields, context);
  const token = await createSpotifyAppClient(app).signInAsApp();
  return { client: createSpotifyClient(token), isUser: false };
}
