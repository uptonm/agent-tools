import { pathPart, requestJson } from "@agent-tools/internal";
import { z } from "zod";
import { clerkApi, settings } from "./settings";

const accounts = z.array(z.object({ email_address: z.string() }));

/** Re-read the owner on the site's active instance. The connector never chooses
 * a target for this request or sees the key, the raw user or an upstream error. */
export async function clerkOwner() {
  const { OWNER_USER_ID, CLERK_OWNER_ID } = settings();
  const { address, secretKey, secretKeyName } = clerkApi();
  const active =
    secretKeyName === "CLERK_SECRET_KEY" ? CLERK_OWNER_ID : OWNER_USER_ID;
  if (!active || !secretKey) throw new Error("Missing Clerk owner settings.");
  const user = await requestJson({
    effect: "read",
    url: `${address}/v1/users/${pathPart(active)}`,
    redirect: "error",
    headers: {
      authorization: `Bearer ${secretKey}`,
      "Clerk-API-Version": "2026-11-18",
    },
    response: z.object({
      id: z.literal(active),
      email_addresses: accounts.min(1),
      external_accounts: accounts,
      saml_accounts: accounts,
      enterprise_accounts: accounts,
    }),
  });
  return {
    ids: CLERK_OWNER_ID ? [OWNER_USER_ID, CLERK_OWNER_ID] : [OWNER_USER_ID],
    emails: [
      ...user.email_addresses,
      ...user.external_accounts,
      ...user.saml_accounts,
      ...user.enterprise_accounts,
    ].map((a) => a.email_address),
  };
}
