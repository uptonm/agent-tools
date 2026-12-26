import { z } from "zod";
import type { LinearClient } from "../client";
import { finishPage, pageInfo, pageOf } from "../pages";

const LABELS =
  "nodes { name parent { name } } pageInfo { hasNextPage endCursor }";
export const ISSUE_LABELS = `labels(first: 50) { ${LABELS} }`;
const label = z.object({
  name: z.string(),
  parent: z.object({ name: z.string() }).nullable(),
});
export const issueLabelsSchema = pageOf(label).extend({
  pageInfo: pageInfo.optional(),
});

const MORE = `
  query TaskIssueLabels($id: String!, $first: Int!, $after: String) {
    issue(id: $id) { labels(first: $first, after: $after) { ${LABELS} } }
  }
`;
const schema = z.object({ issue: z.object({ labels: pageOf(label) }) });

export const issueLabels = (
  client: LinearClient,
  id: string,
  initial: z.output<typeof issueLabelsSchema>,
) =>
  finishPage(initial, async (page) => {
    return (await client.query(MORE, { id, ...page }, schema)).issue.labels;
  });
