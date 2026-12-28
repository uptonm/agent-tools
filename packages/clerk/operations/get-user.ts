import type { User } from "../client";
import type { Clerk } from "../connect";

export function person(user: User) {
  return {
    id: user.id,
    name: [user.first_name, user.last_name].filter(Boolean).join(" "),
    emails: user.email_addresses.map((a) => a.email_address),
    createdAt: user.created_at,
    lastSignInAt: user.last_sign_in_at,
  };
}
export async function getUser({ client }: Clerk, id: string) {
  const user = await client.user(id);
  return {
    environment: "Development",
    ...person(user),
    passwordEnabled: user.password_enabled,
    twoFactorEnabled: user.two_factor_enabled,
    providers: user.external_accounts.map((a) => a.provider),
    saml: user.saml_accounts.length > 0,
    enterprise: user.enterprise_accounts.length > 0,
  };
}
