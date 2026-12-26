import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";
import { type CloudflareClient, createCloudflareClient } from "./client";
import { type Account, findAccount } from "./operations/accounts";
import { ARTIFACT_SCOPES, hasArtifactGrant } from "./scopes";

export const fields = {
  account: {
    label: "account",
    kind: "setting",
    required: false,
    help: "Its name or ID. Only needed when the sign-in reaches more than one account.",
  },
  provisionArtifacts: {
    label: "Artifact token provisioning",
    kind: "switch",
    required: false,
    help: `Add ${Object.values(ARTIFACT_SCOPES).join(", ")} to the OAuth client in Cloudflare, then turn this on and reconnect to grant them.`,
  },
} as const;

/** What the Connect button gets. */
const connectionFields = {
  accessToken: {
    label: "sign-in",
    kind: "secret",
    required: true,
    help: "Press Connect.",
  },
  grantedScopes: {
    label: "granted permissions",
    kind: "setting",
    required: false,
    help: "Given by Cloudflare when connecting.",
  },
  authorizationId: {
    label: "sign-in ID",
    kind: "setting",
    required: false,
    help: "Recorded when you connect Cloudflare.",
  },
} as const;

export interface CloudflareContext {
  readonly client: CloudflareClient;
  readonly mayProvisionArtifacts: boolean;
  readonly authorizationId: string | undefined;
  /** The account that tunnels and Access are looked up in. */
  account(): Promise<Account>;
  /** The host names that Agent Tools itself needs. Throws when they aren't known. */
  ownHosts(): Promise<readonly string[]>;
}

export async function connect(
  context: ToolContext,
): Promise<CloudflareContext> {
  const {
    accessToken,
    account,
    provisionArtifacts,
    grantedScopes,
    authorizationId,
  } = await readFields(
    "cloudflare",
    { ...fields, ...connectionFields },
    context,
  );
  const client = createCloudflareClient(accessToken);
  return {
    client,
    authorizationId,
    mayProvisionArtifacts:
      provisionArtifacts === "yes" && hasArtifactGrant(grantedScopes),
    account: () => findAccount(client, account),
    async ownHosts() {
      if (context.ownHosts) return context.ownHosts();
      throw new ToolError(
        "internal",
        "This can only be changed through the hosted app, which knows the addresses that it depends on.",
      );
    },
  };
}
