import { lines, ToolError } from "@agent-tools/internal";
import type { Clerk } from "../connect";
import { person } from "./get-user";

export async function planDelete({ client, owner }: Clerk, id: string) {
  const who = await owner?.().catch(() => undefined);
  if (
    !who?.ids.length ||
    !who.emails.length ||
    who.emails.some((email) => !email.trim())
  )
    throw new ToolError(
      "not_allowed",
      "Couldn't identify the owner. No user was deleted.",
    );
  const user = await client.user(id);
  const emails = new Set(who.emails.map((email) => email.trim().toLowerCase()));
  const accounts = [
    ...user.email_addresses,
    ...user.external_accounts,
    ...user.saml_accounts,
    ...user.enterprise_accounts,
  ];
  if (
    who.ids.includes(id) ||
    accounts.some((account) =>
      emails.has(account.email_address.trim().toLowerCase()),
    )
  )
    throw new ToolError(
      "not_allowed",
      "The owner's Clerk user cannot be deleted.",
    );
  const info = person(user);
  return {
    description: lines(
      `Permanently delete ${info.name || id} in Development (${id}).`,
      info.emails.join(", ") || "No email address",
      `Signed up on ${new Date(info.createdAt).toISOString()}`,
      info.lastSignInAt === null
        ? "Never signed in"
        : `Last signed in on ${new Date(info.lastSignInAt).toISOString()}`,
    ),
    apply: async () => ({
      environment: "Development",
      ...(await client.remove(id)),
    }),
  };
}
