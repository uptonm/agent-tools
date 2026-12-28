import type { Clerk } from "../connect";
import { person } from "./get-user";
export async function listUsers(
  { client }: Clerk,
  limit: number,
  offset: number,
  email?: string,
) {
  const filter = new URLSearchParams();
  if (email) filter.set("email_address", email);
  const page = new URLSearchParams(filter);
  page.set("limit", String(limit));
  page.set("offset", String(offset));
  const [users, count] = await Promise.all([
    client.users(page),
    client.count(filter),
  ]);
  return {
    environment: "Development",
    users: users.map(person),
    total: count.total_count,
  };
}
