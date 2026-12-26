import {
  modelsOut,
  type Run,
  type Settings,
  type TaskRouting,
} from "../db/queue";
import { workersOf } from "../workers";
import { poolsOf } from "./labels";
import { modelPools } from "./pools";
import { pickModel, type SelectionInputs } from "./selection";

/** A run from before labels needs at least the Sensitive reviewer floor. */
export const routingOfRun = (run: Pick<Run, "routing">): TaskRouting =>
  run.routing ?? {
    difficulty: "Standard",
    risk: "Sensitive",
    raisedByScan: false,
  };

export const reviewPoolOf = (run: Pick<Run, "routing">) =>
  routingOfRun(run).risk;

export async function routingInputs(
  userId: string,
  now: Date,
  settings: Settings,
): Promise<SelectionInputs> {
  const workers = workersOf(userId);
  const requested = Object.values(modelPools(settings)).flatMap((pool) =>
    pool.map(({ model }) => model),
  );
  const [available, out, usage] = await Promise.all([
    workers.models(requested).catch(() => []),
    modelsOut(userId, now),
    workers.usage?.().catch(() => []) ?? [],
  ]);
  return { available, out, usage, now };
}

export function pickBuilder(
  settings: Settings,
  inputs: SelectionInputs,
  routing: NonNullable<Run["routing"]>,
  failed?: Run,
) {
  const { builderPool: pool } = poolsOf(routing);
  return pickModel({
    pool,
    members: modelPools(settings)[pool],
    inputs,
    ...(failed && {
      retry: failed.routing?.choice ?? { model: failed.model, effort: null },
    }),
  });
}

export function pickReader(
  settings: Settings,
  inputs: SelectionInputs,
  author: Pick<Run, "model" | "routing">,
) {
  const pool = reviewPoolOf(author);
  return pickModel({
    pool,
    members: modelPools(settings)[pool],
    inputs,
    author: author.model,
  });
}
