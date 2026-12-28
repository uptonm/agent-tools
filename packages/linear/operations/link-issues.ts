import { type Plan, ToolError, withWhatStays } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import type { LinearContext } from "../connect";
import { describeIssue, readIssueNow } from "./issue-now";
import { save } from "./save";

/** From the first issue's side. */
export const RELATIONS = [
  "blocks",
  "is-blocked-by",
  "duplicates",
  "relates-to",
] as const;
export type Relation = (typeof RELATIONS)[number];

const LINKS = `
  query Links($id: String!) {
    issue(id: $id) {
      relations(first: 250) { nodes { id type relatedIssue { id } } }
      inverseRelations(first: 250) { nodes { id type issue { id } } }
    }
  }
`;

const other = z.object({ id: z.string() });
const linksSchema = z.object({
  issue: z.object({
    relations: z.object({
      nodes: z.array(
        z.object({ id: z.string(), type: z.string(), relatedIssue: other }),
      ),
    }),
    inverseRelations: z.object({
      nodes: z.array(
        z.object({ id: z.string(), type: z.string(), issue: other }),
      ),
    }),
  }),
});

/** In words, for each direction: "ENG-1 blocks ENG-2". */
const VERBS: Record<string, string> = {
  blocks: "blocks",
  duplicate: "is a duplicate of",
  related: "relates to",
  similar: "is similar to",
};

/** Both issues, and what already links them. */
export async function readPair(
  client: LinearClient,
  ref: string,
  relatedRef: string,
) {
  const [issue, related] = await Promise.all([
    readIssueNow(client, ref),
    readIssueNow(client, relatedRef),
  ]);
  if (issue.id === related.id) {
    throw new ToolError("invalid_input", "Those are the same issue.");
  }
  const found = await client.query(LINKS, { id: issue.id }, linksSchema);
  const { relations, inverseRelations } = found.issue;
  const say = (from: string, type: string, to: string) =>
    `${from} ${VERBS[type] ?? type} ${to}`;
  const links = [
    ...relations.nodes
      .filter(({ relatedIssue }) => relatedIssue.id === related.id)
      .map(({ id, type }) => ({
        id,
        text: say(issue.identifier, type, related.identifier),
      })),
    ...inverseRelations.nodes
      .filter((each) => each.issue.id === related.id)
      .map(({ id, type }) => ({
        id,
        text: say(related.identifier, type, issue.identifier),
      })),
  ];
  return { issue, related, links, say, relations, inverseRelations };
}

export const CREATE_LINK = `
  mutation LinkIssues($input: IssueRelationCreateInput!) {
    issueRelationCreate(input: $input) {
      success
      issueRelation { id type }
    }
  }
`;

interface Link {
  issue: string;
  relatedIssue: string;
  relation: Relation;
}

export async function planLink(
  { client }: LinearContext,
  { issue: ref, relatedIssue, relation }: Link,
): Promise<Plan> {
  const pair = await readPair(client, ref, relatedIssue);
  const { links, say } = pair;
  // Linear only knows "blocks", so the other way around swaps the two.
  const isSwapped = relation === "is-blocked-by";
  const from = isSwapped ? pair.related : pair.issue;
  const to = isSwapped ? pair.issue : pair.related;
  const type =
    relation === "duplicates"
      ? "duplicate"
      : relation === "relates-to"
        ? "related"
        : "blocks";
  const text = say(from.identifier, type, to.identifier);
  return {
    description: [
      `Would say that ${text}:`,
      describeIssue(from),
      describeIssue(to),
      ...(links.length > 0
        ? [
            `Now: ${links.map((each) => each.text).join(", ")}. Linear replaces what doesn't fit with the new one.`,
          ]
        : []),
      ...(type === "duplicate"
        ? [`Linear closes ${from.identifier} as a duplicate.`]
        : []),
    ].join("\n"),
    async apply() {
      const { issueRelation } = await save(client, {
        document: CREATE_LINK,
        field: "issueRelationCreate",
        variables: { input: { issueId: from.id, relatedIssueId: to.id, type } },
        result: z.object({
          issueRelation: z.object({ id: z.string(), type: z.string() }),
        }),
        toDo: "link the issues",
      });
      return { link: text, id: issueRelation.id };
    },
  };
}

export const DELETE_LINK = `
  mutation UnlinkIssues($id: String!) {
    issueRelationDelete(id: $id) { success }
  }
`;

export async function planUnlink(
  { client }: LinearContext,
  { issue: ref, relatedIssue }: Omit<Link, "relation">,
): Promise<Plan> {
  const { issue, related, links } = await readPair(client, ref, relatedIssue);
  if (links.length === 0) {
    throw new ToolError(
      "not_found",
      `${issue.identifier} and ${related.identifier} aren't linked.`,
    );
  }
  const texts = links.map(({ text }) => text);
  return {
    description: [
      `Would no longer say that ${texts.join(", or that ")}:`,
      describeIssue(issue),
      describeIssue(related),
    ].join("\n"),
    async apply() {
      for (const [index, { id }] of links.entries()) {
        const gone = texts.slice(0, index).join(", and ");
        await withWhatStays(gone && `No longer says that ${gone}.`, () =>
          save(client, {
            document: DELETE_LINK,
            field: "issueRelationDelete",
            variables: { id },
            result: z.object({}),
            toDo: "unlink the issues",
          }),
        );
      }
      return { removed: texts };
    },
  };
}
