import { ToolError } from "@agent-tools/internal";
import type { CloudflareClient } from "../client";
import { pickOne } from "./pick-one";
import { eachZone, type Zone } from "./zones";

export type Account = Zone["account"];

/** Every account that the sign-in reaches, as its zones say. Asking for the accounts themselves would take another permission. */
export async function listAccounts(
  client: CloudflareClient,
): Promise<Account[]> {
  const accounts = new Map<string, Account>();
  for await (const { account } of eachZone(client)) {
    accounts.set(account.id, account);
  }
  return [...accounts.values()];
}

/** The one the user chose, or else the only one. */
export async function findAccount(
  client: CloudflareClient,
  ref: string | undefined,
): Promise<Account> {
  const accounts = await listAccounts(client);
  if (ref) return pickOne("account", ref, accounts);
  const [account, ...others] = accounts;
  if (!account) {
    throw new ToolError(
      "not_found",
      "This sign-in sees no zones on Cloudflare, so its account can't be told.",
    );
  }
  if (others.length > 0) {
    throw new ToolError(
      "ambiguous",
      "This sign-in reaches more than one Cloudflare account. Choose one in Cloudflare's settings on the Connectors page.",
    );
  }
  return account;
}
