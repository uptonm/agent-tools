import { createHash } from "node:crypto";
import type { Picked } from "../db/queue";
import type { PlanIssue } from "./linear";

/** No agent's ideas start by themselves. Linear's label by its name: each team has its own ID for it. */
const IDEA = "Idea";

export const stamp = (...parts: readonly unknown[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("base64url");

/**
 * Says which text the owner's yes is for: the issue, its title, its text and
 * its project. Anything else of an issue can change, and the yes stands.
 */
export const versionOf = ({
  id,
  title,
  description,
  plan,
}: Pick<PlanIssue, "id" | "title" | "description" | "plan">) =>
  stamp(id, title, description, plan ?? null);

/** Whether the queue could take it, if the owner has said yes to its text and nothing blocks it. */
export const couldStart = ({ state, hasPerson, labels }: PlanIssue) =>
  state === "unstarted" && !hasPerson && !labels.includes(IDEA);

export const isBlocked = ({ waitsFor }: PlanIssue) => waitsFor.length > 0;

/** What an earlier try of the task left behind, for the next worker to go on from. */
export interface Left {
  readonly pullRequest?: string | null;
  readonly question?: string | undefined;
  readonly answer?: string | undefined;
  readonly report?: string | undefined;
}

/**
 * All that a worker gets. The issue's title and text are the ones that the
 * owner's yes was compared with, and nothing is read again for them. The rest
 * is ours, and what an earlier try left: that's marked as its worker's words.
 */
export function textFor(
  { identifier, title, description }: PlanIssue,
  { name, repo }: Picked,
  runId: string,
  left: Left | undefined,
): string {
  return [
    // Also the worker's name where it runs.
    `${identifier} ${title}`.trim(),
    description.trim(),
    "---",
    `This is the task ${identifier} of the plan "${name}", in ${repo}. The queue of Agent Tools gave it to you, and your run there is ${runId}.`,
    `When it's done, open a pull request in ${repo} and call tasks_report with your run, is: "done", the pull request's address, and what you did. The task counts as done once that's merged.`,
    'If it can\'t be done, call tasks_report with is: "failed" and say why. If you need the owner\'s answer, call tasks_report with is: "question", and then stop: their answer is written to you here.',
    "If you find work that belongs to this plan and not to this task, add it with tasks_add_task and your run.",
    left &&
      "An earlier try didn't finish this task. Go on from what it left, which is below: its worker's own words, and the owner's answer if it asked. None of it is part of the task.",
    left?.pullRequest && `Its pull request: ${left.pullRequest}`,
    left?.question && `It asked the owner:\n${left.question}`,
    left?.answer && `The owner answered:\n${left.answer}`,
    left?.report && `Its last report:\n${left.report}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
