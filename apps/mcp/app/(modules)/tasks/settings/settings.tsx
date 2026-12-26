import type { PoolMember } from "../../../../db/queue";
import {
  providers as knownProviders,
  modelProvider,
} from "../../../../design/worker-provider";
import type { Overview } from "../../../../queue/overview";
import {
  BUILDER_POOLS,
  DEFAULT_POOLS,
  modelPools,
  REVIEWER_POOLS,
  SEED_MODELS,
} from "../../../../queue/pools";
import {
  familyOf,
  pickModel,
  providerOf,
  usageKey,
} from "../../../../queue/selection";
import type { PoolRoute } from "./balance";
import { type ModelRow, QueueControls, type SettingsPress } from "./controls";
import styles from "./settings.module.css";
import { usageRoom } from "./usage";

export function QueueSettings({
  overview,
  press,
}: {
  overview: Overview;
  press: SettingsPress;
}) {
  const { settings, models, capacityByMachine, selection } = overview;
  const pools = settings.pools ?? DEFAULT_POOLS;
  const livePools = modelPools(settings);
  const usingPools = settings.pools != null;
  const room = usageRoom(selection.usage, selection.now);
  const stale = new Set(
    [...room]
      .filter(([, usage]) => usage.status === "stale")
      .map(([provider]) => usageKey(provider)),
  );
  const inPools = new Set(
    Object.values(pools).flatMap((pool) => pool.map(({ model }) => model)),
  );
  const inQueue = new Set(
    Object.values(livePools).flatMap((pool) => pool.map(({ model }) => model)),
  );
  const ids = new Set([...inPools, ...inQueue, ...models.map(({ id }) => id)]);
  const offered = new Map(models.map((model) => [model.id, model]));
  const seeds = new Map(SEED_MODELS.map((model) => [model.id, model]));
  const rows: ModelRow[] = Array.from(ids, (id) => {
    const model = offered.get(id);
    const provider = modelProvider(id, model);
    const usage = room.get(provider.id);
    return {
      id,
      instance: providerOf(id),
      name: model?.name ?? seeds.get(id)?.name ?? id,
      provider,
      efforts: model?.efforts ?? [],
      available: model !== undefined,
      ...(usage?.status === "fresh" && { left: usage.left }),
    };
  });
  const providers = [
    ...new Map(
      rows
        .filter(
          ({ id }) => inQueue.has(id) || (!inQueue.size && inPools.has(id)),
        )
        .map(({ provider }) => [provider.id, provider]),
    ).values(),
  ];
  const providerOrder = (id: string) => {
    const index = knownProviders.findIndex((provider) => provider.id === id);
    return index < 0 ? knownProviders.length : index;
  };
  function route(pool: PoolRoute["pool"], author?: string | null): PoolRoute {
    if (author === null) {
      return { pool, note: "Depends on the builder", waiting: [] };
    }
    const members = livePools[pool];
    if (members.length === 0)
      return { pool, note: "No models in the queue", waiting: [] };
    if (members.some(({ model }) => stale.has(familyOf(model) ?? ""))) {
      return { pool, note: "Usage is out of date", waiting: [] };
    }
    const pick = (members: readonly PoolMember[]) =>
      pickModel({
        pool,
        members,
        inputs: selection,
        ...(author && { author }),
      });
    const { choice } = pick(members);
    return {
      pool,
      ...(choice
        ? { next: choice.model, reason: choice.reason }
        : { note: "Waiting for an eligible model" }),
      waiting: members
        .filter((member) => !pick([member]).choice)
        .map(({ model }) => model),
    };
  }
  const builders = BUILDER_POOLS.map((pool) => route(pool));
  const reviews = builders.map(({ next }) =>
    REVIEWER_POOLS.map((pool) => route(pool, next ?? null)),
  );
  const usesFleet = capacityByMachine.some((machine) => !machine.primary);
  const busy =
    capacityByMachine.find(({ primary }) => primary)?.busy ??
    overview.runs.filter(
      ({ state }) => state === "works" || state === "handoff",
    ).length;
  return (
    <div className={styles.settings}>
      <QueueControls
        press={press}
        workers={settings.workers}
        busy={busy}
        usesFleet={usesFleet}
        pools={pools}
        models={rows}
        builders={builders}
        reviews={reviews}
        providers={providers
          .toSorted((a, b) => providerOrder(a.id) - providerOrder(b.id))
          .map((provider) => ({
            ...provider,
            usage: room.get(provider.id) ?? { status: "missing" },
          }))}
        usingPools={usingPools}
      />
    </div>
  );
}
