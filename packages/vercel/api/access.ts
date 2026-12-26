import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";
import { createAppClient, credentialOf, type Team } from "../client";
import { byHand, fields } from "../connect";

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

export interface VercelApiAccess {
  readonly team: Team;
  readonly token: string;
  readonly secrets: readonly string[];
}

/** The same sign-in the handmade tools use: Connect, or a token saved by hand. */
export async function vercelAccess(
  context: ToolContext,
): Promise<VercelApiAccess> {
  const { installationId, teamId, ...app } = await readFields(
    "vercel",
    { ...fields, ...connected },
    context,
  );
  if (!installationId || !teamId) {
    const { token, team } = await readFields("vercel", byHand, context);
    return { team: { slug: team }, token, secrets: [token] };
  }
  const credential = credentialOf(app);
  const { access_token } =
    await createAppClient(credential).createToken(installationId);
  return {
    team: { teamId },
    token: access_token,
    secrets: [access_token, credential.clientSecret],
  };
}

export function vercelUrl(
  path: string,
  query: URLSearchParams,
  team: Team,
): URL {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new ToolError("invalid_input", "Invalid Vercel API path.");
  }
  const address = new URL(path, "https://api.vercel.com");
  const asked = new URLSearchParams(query);
  asked.delete("teamId");
  asked.delete("slug");
  address.search = asked.toString();
  for (const [name, value] of Object.entries(team)) {
    if (value !== undefined) address.searchParams.set(name, value);
  }
  return address;
}
