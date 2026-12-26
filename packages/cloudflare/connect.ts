import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";
import { type CloudflareClient, createCloudflareClient } from "./client";
import { type Account, findAccount } from "./operations/accounts";
import { ARTIFACT_TOKEN_SCOPE } from "./scopes";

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
    help: "After adding Account API Tokens Write to the OAuth client in Cloudflare, turn this on and reconnect to grant it and Workers R2 Storage Write.",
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
} as const;

export interface CloudflareContext {
  readonly client: CloudflareClient;
  readonly mayProvisionArtifacts: boolean;
  /** The account that tunnels and Access are looked up in. */
  account(): Promise<Account>;
  /** The host names that Agent Tools itself needs. Throws when they aren't known. */
  ownHosts(): Promise<readonly string[]>;
}

export async function connect(
  context: ToolContext,
): Promise<CloudflareContext> {
  const { accessToken, account, provisionArtifacts, grantedScopes } =
    await readFields("cloudflare", { ...fields, ...connectionFields }, context);
  const client = createCloudflareClient(accessToken);
  return {
    client,
    mayProvisionArtifacts:
      provisionArtifacts === "yes" &&
      [ARTIFACT_TOKEN_SCOPE, "workers-r2.write"].every((scope) =>
        grantedScopes?.split(" ").includes(scope),
      ),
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
