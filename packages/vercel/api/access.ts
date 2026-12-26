import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";
import { createAppClient, credentialOf, type Team } from "../client";
import { fields } from "../connect";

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
  readonly team: { readonly teamId: string };
  readonly token: string;
  readonly secrets: readonly string[];
}

/** A connected installation proves which team the API tools may use. */
export async function vercelAccess(
  context: ToolContext,
): Promise<VercelApiAccess> {
  const { installationId, teamId, ...app } = await readFields(
    "vercel",
    { ...fields, ...connected },
    context,
  );
  if (!installationId || !teamId) {
    throw new ToolError(
      "missing_key",
      "Connect the Vercel integration on the Connectors page before using API tools.",
    );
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
