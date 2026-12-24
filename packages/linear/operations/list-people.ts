import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, EVERYTHING, pageOf } from "../pages";

const EVERYONE = `
  query Everyone($first: Int!, $after: String) {
    users(first: $first, after: $after) {
      nodes { id name displayName email isMe admin guest app }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const everyoneSchema = z.object({
  users: pageOf(
    z.object({
      id: z.string(),
      name: z.string(),
      displayName: z.string(),
      email: z.string(),
      isMe: z.boolean(),
      admin: z.boolean(),
      guest: z.boolean(),
      /** An integration, and not a person. */
      app: z.boolean(),
    }),
  ),
});

/** Everyone whose account is active. */
export async function listPeople(client: LinearClient) {
  const { nodes, hasMore } = await collect(
    EVERYTHING,
    async (page) => (await client.query(EVERYONE, page, everyoneSchema)).users,
  );
  return { people: nodes, hasMore };
}
