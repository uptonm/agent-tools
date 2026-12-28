import type { Clerk } from "../connect";
export async function listSignIns(
  { client }: Clerk,
  input: {
    limit: number;
    email?: string | undefined;
    status?: string | undefined;
    cursor?: string | undefined;
    failure?: string | undefined;
  },
) {
  const query = new URLSearchParams({ limit: String(input.limit) });
  query.append("group_type", "sign_in");
  query.append("group_type", "sign_up");
  if (input.status) query.set("status", input.status);
  if (input.cursor) query.set("starting_after", input.cursor);
  if (input.failure) query.set("type", input.failure);
  if (input.email)
    query.set(
      input.failure ? "payload_filter[identifier]" : "identifier",
      input.email,
    );
  const { data, cursor } = await client.logs(query);
  return {
    environment: "Development",
    flows: data,
    cursor,
    scope:
      "Only events Clerk received in this window. Unknown means the search was partial.",
  };
}
