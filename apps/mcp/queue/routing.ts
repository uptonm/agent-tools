import {
  type ModelPools,
  modelsOut,
  type Run,
  type Settings,
  type TaskRouting,
  wrongsOf,
} from "../db/queue";
import { workersOf } from "../workers";
import { poolsOf } from "./labels";
import { modelPools } from "./pools";
import {
  eligibleInPool,
  eligibleReader,
  pickModel,
  type SelectionInputs,
} from "./selection";

/** A run from before labels needs at least the Sensitive reviewer floor. */
export const routingOfRun = (run: Pick<Run, "routing">): TaskRouting =>
  run.routing ?? {
    difficulty: "Standard",
    risk: "Sensitive",
    raisedByScan: false,
  };

export const reviewPoolOf = (run: Pick<Run, "routing">) =>
  routingOfRun(run).risk;

export function builderNeedsHandoff(
  model: string,
  current: NonNullable<Run["routing"]>,
  routing: TaskRouting,
  pools: ModelPools,
) {
  const { builderPool } = poolsOf(routing);
  return (
    (routing.risk === "Sensitive" && current.choice?.pool === "Light") ||
    (builderPool !== poolsOf(current).builderPool &&
      (!eligibleInPool(model, builderPool) ||
        !pools[builderPool].some(
          ({ model: member, effort }) =>
            member === model && effort === current.choice?.effort,
        )))
  );
}

export function qualified(author: Run, reader: Run) {
  const pool = reviewPoolOf(author);
  const choice = reader.routing?.choice;
  return (
    choice?.pool === pool &&
    choice.model === reader.model &&
    eligibleReader(pool, author.model, reader.model)
  );
}

export const REVIEW_SENT_BACK = "review sent back";

export async function sentBackWrongs(author: Run) {
  return (await wrongsOf(author)).filter(
    (reader) =>
      reader.lastWords === REVIEW_SENT_BACK && qualified(author, reader),
  );
}

export async function routingInputs(
  userId: string,
  now: Date,
  settings: Settings,
  moreModels: readonly string[] = [],
): Promise<SelectionInputs> {
  const workers = workersOf(userId);
  const requested = Object.values(modelPools(settings)).flatMap((pool) =>
    pool.map(({ model }) => model),
  );
  const [available, out, usage] = await Promise.all([
    workers.models([...requested, ...moreModels]).catch(() => []),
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
