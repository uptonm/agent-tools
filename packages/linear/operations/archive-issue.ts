import type { Plan } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearContext } from "../connect";
import { describeIssue, type IssueNow, readIssueNow } from "./issue-now";
import { save } from "./save";

/** Linear takes the sub-issues along each time. */
const describeAll = (issue: IssueNow): string => {
  const { nodes, pageInfo } = issue.children;
  if (nodes.length === 0) return describeIssue(issue);
  const names = nodes.map(({ identifier, title }) => `${identifier} ${title}`);
  const more = pageInfo.hasNextPage ? ", and more" : "";
  return `${describeIssue(issue)}, with its sub-issues: ${names.join(", ")}${more}`;
};

const describeNow = ({ archivedAt, trashed }: IssueNow): string[] => {
  if (trashed) return ["It's in the trash now."];
  return archivedAt ? ["It's archived now."] : [];
};

interface Move {
  field: "issueArchive" | "issueUnarchive" | "issueDelete";
  name: string;
  /** "Would archive ENG-1 ..." */
  verb: string;
  hint: string;
}

const planMove =
  ({ field, name, verb, hint }: Move) =>
  async (
    { client }: LinearContext,
    { issue: ref }: { issue: string },
  ): Promise<Plan> => {
    const issue = await readIssueNow(client, ref);
    return {
      description: [
        `Would ${verb} ${describeAll(issue)}.`,
        ...describeNow(issue),
        hint,
      ].join("\n"),
      async apply() {
        await save(client, {
          document: `mutation ${name}($id: String!) { ${field}(id: $id) { success } }`,
          field,
          variables: { id: issue.id },
          result: z.object({}),
          toDo: `${verb} the issue`,
        });
        const { identifier, title, url } = issue;
        return { issue: { identifier, title, url }, done: name };
      },
    };
  };

export const planArchive = planMove({
  field: "issueArchive",
  name: "ArchiveIssue",
  verb: "archive",
  hint: "linear_restore_issue brings it back.",
});

export const planRestore = planMove({
  field: "issueUnarchive",
  name: "RestoreIssue",
  verb: "restore",
  hint: "It's in the normal lists again after that.",
});

/** Never with `permanentlyDelete`, which skips the trash. */
export const planDelete = planMove({
  field: "issueDelete",
  name: "DeleteIssue",
  verb: "delete",
  hint: "It stays in Linear's trash for 30 days, and then it's gone. Until then, linear_restore_issue brings it back.",
});
