import type { TaskListIssue } from "@agent-tools/linear/tasks";

export const filters = {
  open: "Open",
  ideas: "Ideas",
  done: "Done",
  all: "All",
} as const;

export type Filter = keyof typeof filters;

export type ListedIssue = TaskListIssue & { detailsUnavailable?: true };

export interface Progress {
  done: number;
  total: number;
}

export interface Branch {
  issue: ListedIssue;
  kind: "Epic" | "Task" | "Idea" | "Spike";
  children: Branch[];
  progress: Progress;
}

const hasLabel = (issue: TaskListIssue, name: string) =>
  issue.labels.some((label) => label.name === name);

export const isIdea = (issue: TaskListIssue) => hasLabel(issue, "Idea");

export const shows = (issue: TaskListIssue, filter: Filter) =>
  filter === "all" ||
  (filter === "ideas" && isIdea(issue)) ||
  (filter === "done" && issue.state === "completed") ||
  (filter === "open" && !issue.closed);

/** Retain the parent of a matching child, even when the parent is closed. */
export function treeOf(issues: readonly ListedIssue[]) {
  const nodes = new Map(issues.map((issue) => [issue.id, issue]));
  const children = new Map<string, ListedIssue[]>();
  const roots: ListedIssue[] = [];
  for (const issue of issues) {
    const parent = issue.parentId && nodes.get(issue.parentId);
    if (parent && parent.id !== issue.id) {
      const siblings = children.get(parent.id) ?? [];
      siblings.push(issue);
      children.set(parent.id, siblings);
    } else {
      roots.push(issue);
    }
  }

  const visited = new Set<string>();
  function branch(issue: ListedIssue): Branch {
    visited.add(issue.id);
    const below = (children.get(issue.id) ?? [])
      .filter(({ id }) => !visited.has(id))
      .map(branch);
    const epic = below.length > 0 || hasLabel(issue, "Epic");
    const progress = below.length
      ? sumProgress(below)
      : {
          done: Number(issue.state === "completed"),
          total: 1,
        };
    return {
      issue,
      children: below,
      progress,
      kind: epic
        ? "Epic"
        : hasLabel(issue, "Spike")
          ? "Spike"
          : isIdea(issue)
            ? "Idea"
            : "Task",
    };
  }
  const tree = roots.map(branch);
  // Show inconsistent links as rows too, without walking a cycle.
  for (const issue of issues) {
    if (!visited.has(issue.id)) tree.push(branch(issue));
  }
  return tree;
}

export function sumProgress(branches: readonly Branch[]): Progress {
  return branches.reduce(
    (sum, { progress }) => ({
      done: sum.done + progress.done,
      total: sum.total + progress.total,
    }),
    { done: 0, total: 0 },
  );
}

export function matching(
  branches: readonly Branch[],
  filter: Filter,
  find: string,
  exact: boolean,
  projectMatches: boolean,
): Branch[] {
  return branches.flatMap((branch) => {
    const { issue } = branch;
    const matches =
      projectMatches ||
      (exact
        ? issue.identifier.toLowerCase() === find
        : `${issue.identifier} ${issue.title}`.toLowerCase().includes(find));
    const children = matching(branch.children, filter, find, exact, matches);
    return children.length > 0 || (matches && shows(issue, filter))
      ? [{ ...branch, children }]
      : [];
  });
}
