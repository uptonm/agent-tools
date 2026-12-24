import { z } from "zod";

/** What every list of issues asks for. */
export const ISSUE_ROW = `
  id identifier title url priority priorityLabel dueDate updatedAt
  state { name type }
  assignee { name displayName }
  project { name }
`;

export const issueRowSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  url: z.url(),
  priority: z.number(),
  priorityLabel: z.string(),
  dueDate: z.string().nullable(),
  updatedAt: z.string(),
  state: z.object({ name: z.string(), type: z.string() }),
  assignee: z.object({ name: z.string(), displayName: z.string() }).nullable(),
  project: z.object({ name: z.string() }).nullable(),
});

/** The same, without what else a query asked for. */
export function toIssueRow(issue: z.output<typeof issueRowSchema>) {
  const { assignee, project, ...row } = issueRowSchema.parse(issue);
  return {
    ...row,
    assignee: assignee && (assignee.displayName || assignee.name),
    project: project?.name,
  };
}

export type IssueRow = ReturnType<typeof toIssueRow>;
