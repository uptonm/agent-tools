import type { Difficulty, TaskLabelState, TaskRouting } from "../db/queue";
import type { PlanIssue } from "./linear";

const STANDARD = "Standard" satisfies Difficulty;
const difficulties = ["Light", STANDARD, "Hard"] as const;
type LinearTaskLabels = TaskLabelState["linear"];
const rank = (difficulty: Difficulty | null) =>
  difficulty === null ? -1 : difficulties.indexOf(difficulty);

const harder = (first: Difficulty, second: Difficulty) =>
  rank(first) >= rank(second) ? first : second;

const sensitiveWords =
  /(?<![a-z0-9])(?:may[-_\s]call|permissions?|approvals?|keys?|tokens?|sessions?|auth(?:entication|orization)?|dns|delet(?:e[sd]?|ing|ions?))(?![a-z0-9])/i;

export function linearLabelsOf({
  labels,
}: Pick<PlanIssue, "labels">): LinearTaskLabels {
  return {
    // Linear allows one label in a single-select group. If it returns several, take the hardest.
    difficulty:
      difficulties.findLast((difficulty) =>
        labels.some(
          ({ name, parent }) =>
            name === difficulty && parent?.name === "Difficulty",
        ),
      ) ?? null,
    sensitive: labels.some(
      ({ name, parent }) => name === "Sensitive" && parent === null,
    ),
  };
}

/** A raise never cancels an earlier raise, even if two people ask for different ones. */
export function raiseRouting(
  current: TaskRouting,
  raise: {
    difficulty?: Difficulty | undefined;
    sensitive?: boolean | undefined;
  },
  owner?: Pick<TaskLabelState, "ownerDifficulty" | "ownerRoutine">,
): TaskRouting {
  return {
    raisedByScan: current.raisedByScan,
    difficulty:
      owner?.ownerDifficulty ??
      harder(current.difficulty, raise.difficulty ?? current.difficulty),
    risk: raise.sensitive && !owner?.ownerRoutine ? "Sensitive" : current.risk,
  };
}

/** The pools for a task or run's current routing. Older runs get a Sensitive review. */
export function poolsOf(
  routing: Pick<TaskRouting, "difficulty" | "risk"> | null,
) {
  const difficulty = routing?.difficulty ?? STANDARD;
  const risk = routing?.risk ?? "Sensitive";
  return {
    builderPool:
      risk === "Sensitive" ? harder(difficulty, STANDARD) : difficulty,
    reviewerPool: risk,
  };
}

export function labelsNeedApproval(
  incoming: LinearTaskLabels,
  saved: TaskLabelState | null | undefined,
) {
  if (!saved) return false;
  return (
    rank(incoming.difficulty ?? STANDARD) <
      rank(saved.linear.difficulty ?? STANDARD) ||
    (saved.linear.sensitive && !incoming.sensitive) ||
    (saved.ownerRoutine === true && incoming.sensitive) ||
    (saved.ownerDifficulty !== undefined &&
      (incoming.difficulty ?? STANDARD) !== saved.ownerDifficulty)
  );
}

type LabelledIssue = Pick<PlanIssue, "title" | "description" | "labels">;

/** What an owner approval would authorize. The owner can approve a lower label. */
export function reviewedLabels(
  issue: LabelledIssue,
  previous?: TaskLabelState | null,
): TaskLabelState {
  const linear = linearLabelsOf(issue);
  const difficulty = linear.difficulty ?? STANDARD;
  const ownerDifficulty =
    previous &&
    (previous.ownerDifficulty ||
      rank(difficulty) < rank(previous.routing.difficulty))
      ? difficulty
      : undefined;
  const ownerRoutine =
    !linear.sensitive &&
    (previous?.linear.sensitive === true || previous?.ownerRoutine === true);
  const raisedByScan =
    !linear.sensitive &&
    !ownerRoutine &&
    sensitiveWords.test(`${issue.title}\n${issue.description}`);
  return {
    linear,
    ownerDifficulty,
    ownerRoutine,
    routing: {
      difficulty,
      risk: linear.sensitive || raisedByScan ? "Sensitive" : "Routine",
      raisedByScan,
    },
  };
}

/** At pickup, keep the floor from the last approval and every raise since it. */
export function pickupLabels(
  issue: LabelledIssue,
  saved?: TaskLabelState | null,
): TaskLabelState {
  // A disappearance in Linear is never evidence that the owner wanted a downgrade.
  const incoming = reviewedLabels(issue);
  if (!saved) return incoming;
  const { difficulty, sensitive } = incoming.linear;
  const routing = raiseRouting(
    saved.routing,
    {
      difficulty: incoming.routing.difficulty,
      sensitive: incoming.routing.risk === "Sensitive",
    },
    saved,
  );
  return {
    ...saved,
    linear: {
      difficulty:
        !saved.ownerDifficulty &&
        rank(difficulty) > rank(saved.linear.difficulty)
          ? difficulty
          : saved.linear.difficulty,
      sensitive: (!saved.ownerRoutine && sensitive) || saved.linear.sensitive,
    },
    routing: {
      ...routing,
      raisedByScan:
        saved.routing.raisedByScan ||
        (saved.routing.risk === "Routine" &&
          routing.risk === "Sensitive" &&
          incoming.routing.raisedByScan),
    },
  };
}

export function labelChips(
  linear: LinearTaskLabels,
  { difficulty, risk, raisedByScan }: TaskRouting,
) {
  return {
    difficulty,
    risk,
    raisedByScan,
    ...poolsOf({ difficulty, risk }),
    unlabeled: linear.difficulty === null && !linear.sensitive,
  };
}

export type TaskLabelChips = ReturnType<typeof labelChips>;
