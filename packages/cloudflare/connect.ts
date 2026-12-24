import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";
import { type CloudflareClient, createCloudflareClient } from "./client";
import { type Account, findAccount } from "./operations/accounts";

export const fields = {
  account: {
    label: "account",
    kind: "setting",
    required: false,
    help: "Its name or ID. Only needed when the sign-in reaches more than one account.",
  },
} as const;

/** The server's OAuth client. */
export const appFields = {
  clientId: {
    label: "client ID",
    kind: "setting",
    required: true,
    help: "Cloudflare shows it once the client is made.",
  },
  clientSecret: {
    label: "client secret",
    kind: "secret",
    required: true,
    help: "Cloudflare shows it once.",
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
} as const;

export interface CloudflareContext {
  readonly client: CloudflareClient;
  /** The account that tunnels and Access are looked up in. */
  account(): Promise<Account>;
  /** The host names that Agent Tools itself needs. Throws when they aren't known. */
  ownHosts(): Promise<readonly string[]>;
}

export async function connect(
  context: ToolContext,
): Promise<CloudflareContext> {
  const { accessToken, account } = await readFields(
    "cloudflare",
    { ...fields, ...connectionFields },
    context,
  );
  const client = createCloudflareClient(accessToken);
  return {
    client,
    account: () => findAccount(client, account),
    async ownHosts() {
      if (context.ownHosts) return context.ownHosts();
      throw new ToolError(
        "internal",
        "DNS records can only be changed through the hosted app, which knows the ones it depends on.",
      );
    },
  };
}
