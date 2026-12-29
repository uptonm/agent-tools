import { ToolError } from "@agent-tools/internal";
import { approvals, canPauseTask, readSettings } from "../db/queue";
import { ask } from "../decisions/ask";
import type { NewDecision } from "../decisions/kind";
import { listIssues } from "./linear";
import { TASK_PAUSED } from "./runs";
import { couldStart, hasCurrentYes, stamp } from "./text";

export async function pauseTask(
  userId: string,
  askedBy: NewDecision["askedBy"],
  task: string,
  reason: string,
) {
  const { projects } = await readSettings(userId);
  const matches = (
    await listIssues(
      userId,
      projects.map((p) => p.id),
    )
  ).filter((i) => i.identifier === task);
  const issue = matches[0];
  const yes = issue && (await approvals(userId, [issue.id])).get(issue.id);
  if (
    matches.length !== 1 ||
    !issue ||
    !yes ||
    !couldStart(issue, yes.version) ||
    !hasCurrentYes(issue, yes)
  )
    throw new ToolError(
      "invalid_input",
      "Choose one approved task that hasn't started from tasks_list_tasks.",
    );
  const title = "Release a paused task";
  const words = `${task} · ${issue.title}\n\n${reason}`;
  await ask(
    userId,
    {
      kind: TASK_PAUSED,
      about: issue.id,
      askedBy,
      context: { title, words, version: stamp(issue.id, title, words) },
      notice: {
        title,
        text: "A task is paused until you release it in Approvals.",
      },
    },
    async (transaction) => {
      if (!(await canPauseTask(transaction, userId, yes)))
        throw new ToolError(
          "invalid_input",
          "The task changed or a worker has already taken it.",
        );
    },
  );
  return "The task is paused. Only the owner can release it in Approvals.";
}
