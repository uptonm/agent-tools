import { providerOf as workerProvider } from "../../../../design/worker-provider";
import type { Overview } from "../../../../queue/overview";
import {
  DEFAULT_POOLS,
  POOL_NAMES,
  SEED_MODELS,
} from "../../../../queue/pools";
import { pickModel, providerOf, usageKey } from "../../../../queue/selection";
import { type ModelRow, QueueControls, type SettingsPress } from "./controls";
import styles from "./settings.module.css";

export function QueueSettings({
  overview,
  press,
}: {
  overview: Overview;
  press: SettingsPress;
}) {
  const { settings, models, remaining, capacityByMachine, selection } =
    overview;
  const pools = settings.pools ?? DEFAULT_POOLS;
  const ids = new Set([
    ...Object.values(pools).flatMap((pool) => pool.map(({ model }) => model)),
    ...models.map(({ id }) => id),
  ]);
  const offered = new Map(models.map((model) => [model.id, model]));
  const seeds = new Map(SEED_MODELS.map((model) => [model.id, model]));
  const rows: ModelRow[] = Array.from(ids, (id) => {
    const model = offered.get(id);
    const source = providerOf(id);
    const fromId = workerProvider(source);
    const brand = model?.providerDriver
      ? workerProvider(model.providerDriver)
      : fromId.mark
        ? fromId
        : workerProvider(model?.provider ?? source);
    const provider = {
      ...brand,
      id: source,
      name: fromId.mark ? fromId.name : (model?.provider ?? brand.name),
    };
    return {
      id,
      name: model?.name ?? seeds.get(id)?.name ?? id,
      provider,
      efforts: model?.efforts ?? [],
      available: model !== undefined,
      left:
        remaining.get(usageKey(source)) ?? remaining.get(usageKey(brand.id)),
    };
  });
  const routes = POOL_NAMES.map((pool) => {
    const pick = pickModel({ pool, members: pools[pool], inputs: selection });
    return {
      pool,
      next: pick.choice?.model,
      waiting: pools[pool]
        .filter(
          (member) =>
            !pickModel({ pool, members: [member], inputs: selection }).choice,
        )
        .map(({ model }) => model),
    };
  });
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
        routes={routes}
        usingPools={settings.pools != null}
      />
    </div>
  );
}
