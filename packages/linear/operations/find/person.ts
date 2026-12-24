import { z } from "zod";
import type { LinearClient } from "../../client";
import { collect, EVERYTHING, pageOf } from "../../pages";
import { isSame, isUuid, pickOne } from "./pick-one";

const PEOPLE = `
  query People($filter: UserFilter, $first: Int!, $after: String) {
    users(filter: $filter, first: $first, after: $after) {
      nodes { id name displayName email }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const peopleSchema = z.object({
  users: pageOf(
    z.object({
      id: z.string(),
      name: z.string(),
      displayName: z.string(),
      email: z.string(),
    }),
  ),
});

const ME = `query Me { viewer { id } }`;
const meSchema = z.object({ viewer: z.object({ id: z.string() }) });

/** "me", or the one person with this id, email or name. */
export async function findPersonId(
  client: LinearClient,
  name: string,
): Promise<string> {
  if (isSame(name, "me")) {
    return (await client.query(ME, {}, meSchema)).viewer.id;
  }
  const is = { eqIgnoreCase: name };
  const filter = isUuid(name)
    ? { id: { eq: name.toLowerCase() } }
    : { or: [{ email: is }, { name: is }, { displayName: is }] };
  const { nodes } = await collect(
    EVERYTHING,
    async (page) =>
      (await client.query(PEOPLE, { filter, ...page }, peopleSchema)).users,
  );
  const byEmail = nodes.filter(({ email }) => isSame(email, name));
  const matches = byEmail.length > 0 ? byEmail : nodes;
  return pickOne(
    "person",
    name,
    matches,
    (person) => `${person.name} (${person.email})`,
  ).id;
}
