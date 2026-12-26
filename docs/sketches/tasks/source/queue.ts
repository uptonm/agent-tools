/**
 * The sketches' view of the made-up tasks: what each one is (idea, spike, task
 * or epic), one plain state, and who holds which worker place.
 */

import {
  findTask,
  MODELS,
  type Moment,
  PLACES,
  type Project,
  projects,
  REVIEWER,
  type Task,
  tasksOf,
} from "./data";
import { BUILDERS, type Difficulty } from "./models";

export type Kind = "Idea" | "Spike" | "Task" | "Epic";

const SPIKES = new Set(["UPT-322", "UPT-380"]);

export const kindOf = (task: Task): Kind => {
  if (SPIKES.has(task.id)) return "Spike";
  return task.standing.is === "idea" ? "Idea" : "Task";
};

export function board(moment: Moment): Project[] {
  const all = projects(moment);
  const running = moment === "running";
  const [security, connectors] = all;
  if (!security || !connectors) return all;
  security.items.push({
    id: "UPT-380",
    title: "How two people could share what waits for approval",
    standing: { is: "line", place: 5 },
  });
  // The Clerk connector is being researched, in a place that nothing else wanted.
  connectors.items = connectors.items.map((item) =>
    item.id === "UPT-322"
      ? {
          id: item.id,
          title: item.title,
          standing: running
            ? { is: "works", step: 0, model: MODELS[1].name, since: "21 min" }
            : { is: "line", place: 6 },
        }
      : item,
  );
  const read = findTask(all, "UPT-368");
  if (read?.standing.is === "you") {
    read.standing = {
      is: "you",
      words: "Needs your read",
      more: "It changes what errors say about your home, and you never approved its text.",
      press: "Read it",
    };
  }
  const asks = findTask(all, "UPT-308");
  if (asks?.standing.is === "you") {
    asks.standing = {
      is: "you",
      words: "Asks about a permission",
      more: "May it ask Spotify for one more, for a playlist's cover?",
      press: "Answer",
    };
  }
  const priorities: Record<string, 1 | 2 | 3 | 4> = {
    "UPT-309": 2,
    "UPT-369": 2,
    "UPT-310": 3,
    "UPT-311": 4,
    "UPT-380": 4,
  };
  for (const [id, priority] of Object.entries(priorities)) {
    const task = findTask(all, id);
    if (task) task.priority = priority;
  }
  // Who builds comes from the pool that the task's difficulty picks.
  const builders = {
    "UPT-367": "Claude Haiku 5.5, low",
    "UPT-305": "GPT-6.2 Sol, medium",
    "UPT-322": "Claude Sonnet 5.6, medium",
  };
  for (const [id, model] of Object.entries(builders)) {
    const task = findTask(all, id);
    if (task?.standing.is === "works") task.standing.model = model;
  }
  return all;
}

const named = (all: Project[], id: string) => findTask(all, id)?.title ?? id;

/** "Blocked by" and the task's own name. */
export function blockedBy(all: Project[], task: Task): string | undefined {
  const [first, ...rest] = (task.after ?? []).filter(
    (id) => findTask(all, id)?.standing.is !== "done",
  );
  if (!first) return undefined;
  const more = rest.length > 0 ? `, and ${rest.length} more` : "";
  return `Blocked by ${first} ${named(all, first)}${more}`;
}

const BUILDS = ["Building", "In review", "Checks running", "Merging"];

/** The one state that a row says. */
export function stateOf(all: Project[], task: Task): string {
  const { standing } = task;
  const kind = kindOf(task);
  if (standing.is === "done") return "Done";
  if (standing.is === "you") return standing.words;
  if (standing.is === "works") {
    return kind === "Spike" ? "Researching" : (BUILDS[standing.step] ?? "");
  }
  if (standing.is === "idea") return "Spiked when idle";
  const blocked = blockedBy(all, task);
  if (blocked) return blocked;
  if (standing.is === "open") return "Not approved";
  if (standing.is === "line" && standing.place === 0) {
    return "Starts at the next free place";
  }
  return kind === "Spike" ? "When a place is idle" : "Waiting";
}

/** The one press of a row that can jump the line, named after what it starts. */
export function nowOf(all: Project[], task: Task): string | undefined {
  const { standing } = task;
  if (standing.is === "idea") return "Spike now";
  if (blockedBy(all, task)) return undefined;
  if (standing.is !== "open" && standing.is !== "line") return undefined;
  if (standing.is === "line" && standing.place === 0) return undefined;
  return kindOf(task) === "Spike" ? "Research now" : "Build now";
}

/** The first of the pool that a task's difficulty picks. */
const firstOf = (id: string) => {
  const [first] = BUILDERS[labelsOf(id).difficulty];
  return first ? `${first.model}, ${first.effort}` : "";
};

/** "Now": the next free place. It stops nobody who's at work. */
export function jump(before: Project[], id: string): Project[] {
  const all = structuredClone(before);
  const task = findTask(all, id);
  if (!task) return all;
  if (task.standing.is === "idea") SPIKES.add(id);
  task.standing =
    placed(all).length < PLACES
      ? { is: "works", step: 0, model: firstOf(id), since: "just now" }
      : { is: "line", place: 0 };
  return all;
}

const under = (all: Project[]) =>
  tasksOf(all).filter(({ standing }) => standing.is === "works");

/** Who holds a worker place: what's being built or researched. */
export const placed = (all: Project[]) =>
  under(all).filter(
    ({ standing }) => standing.is === "works" && standing.step === 0,
  );

/** What's built, and is now read or checked. It holds no place. */
export const afterBuild = (all: Project[]) =>
  under(all)
    .filter(({ standing }) => standing.is === "works" && standing.step > 0)
    .map((task) => ({
      task,
      words:
        task.standing.is !== "works"
          ? ""
          : task.standing.step === 1
            ? `In review by ${REVIEWER}, ${task.standing.since}`
            : `Checks running, ${task.standing.since}`,
    }));

/** Waiting work that nothing blocks: by priority, and spikes after it. */
export const next = (all: Project[]) =>
  tasksOf(all)
    .filter((task) => task.standing.is === "line" && !blockedBy(all, task))
    .toSorted(
      (one, other) =>
        Number(kindOf(one) === "Spike") - Number(kindOf(other) === "Spike") ||
        (one.priority || 5) - (other.priority || 5),
    );

/** For direction B: an epic that nobody has approved yet. */
export function withNewEpic(all: Project[]): Project[] {
  const task = (id: string, title: string) => ({
    id,
    title,
    standing: { is: "open" } as const,
  });
  all[0]?.items.push({
    id: "UPT-382",
    title: "Ask again before what can't be undone",
    standing: { is: "open" },
    tasks: [
      task("UPT-383", "List every tool that deletes for good"),
      task("UPT-384", "Say in the question what will be gone"),
      task("UPT-385", "Keep that question out of the activity log"),
    ],
  });
  return all;
}

/** Every task of an epic approved at once. What's blocked waits its turn. */
export function startAll(before: Project[], ids: string[]): Project[] {
  return ids.reduce((all, id) => {
    const task = findTask(all, id);
    if (!task || !blockedBy(all, task)) return jump(all, id);
    const next = structuredClone(all);
    const same = findTask(next, id);
    if (same) same.standing = { is: "waits" };
    return next;
  }, before);
}

const LABELS: Record<string, [Difficulty, boolean]> = {
  "UPT-306": ["Hard", true],
  "UPT-308": ["Standard", true],
  "UPT-312": ["Light", false],
  "UPT-313": ["Light", false],
  "UPT-344": ["Hard", true],
  "UPT-345": ["Light", false],
  "UPT-367": ["Light", false],
  "UPT-368": ["Hard", true],
  "UPT-369": ["Light", false],
  "UPT-380": ["Hard", false],
  "UPT-383": ["Light", false],
  "UPT-385": ["Standard", true],
};

/** A task's difficulty and risk. Without a label it's Standard and Routine. */
export function labelsOf(id: string) {
  const [difficulty, isSensitive] = LABELS[id] ?? ["Standard", false];
  return { difficulty, isSensitive };
}
