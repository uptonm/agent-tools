import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../../client";
import { collect, EVERYTHING, pageOf } from "../../pages";
import { isSame, isUuid, pickOne } from "./pick-one";

const LABELS = `
  query Labels($filter: IssueLabelFilter, $first: Int!, $after: String) {
    issueLabels(filter: $filter, first: $first, after: $after) {
      nodes { id name description color isGroup parent { name } team { id key } }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const labelSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  color: z.string(),
  isGroup: z.boolean(),
  parent: z.object({ name: z.string() }).nullable(),
  /** Null for a label of the whole workspace. */
  team: z.object({ id: z.string(), key: z.string() }).nullable(),
});
export type Label = z.output<typeof labelSchema>;

export const readLabels = (client: LinearClient, filter: object = {}) =>
  collect(EVERYTHING, async (page) => {
    const schema = z.object({ issueLabels: pageOf(labelSchema) });
    const variables = { filter, ...page };
    return (await client.query(LABELS, variables, schema)).issueLabels;
  });

const describe = ({ name, team, id }: Label) =>
  `${name} (${team ? team.key : "whole workspace"}, ${id})`;

/** The labels with these names or IDs that an issue of the team can have. */
export async function findLabels(
  client: LinearClient,
  teamId: string,
  names: readonly string[],
): Promise<Label[]> {
  if (names.length === 0) return [];
  const { nodes } = await readLabels(client, {
    or: names.map((name) =>
      isUuid(name)
        ? { id: { eq: name.toLowerCase() } }
        : { name: { eqIgnoreCase: name } },
    ),
  });
  return names.map((name) => {
    const byId = nodes.filter(({ id }) => isSame(id, name));
    const label = pickOne(
      "label",
      name,
      byId.length > 0
        ? byId
        : nodes.filter(
            (each) =>
              isSame(each.name, name) &&
              !each.isGroup &&
              (each.team === null || each.team.id === teamId),
          ),
      describe,
    );
    if (!label.isGroup) return label;
    throw new ToolError(
      "invalid_input",
      `"${label.name}" is a group of labels. Use one of the labels in it.`,
    );
  });
}
