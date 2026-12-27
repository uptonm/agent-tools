"use client";

import {
  Badge,
  BottomSheet,
  Button,
  DropdownMenu,
  Icon,
  IconButton,
  InlineAlert,
  Select,
  TextLink,
} from "@agent-tools/design-kit";
import {
  type KeyboardEvent,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import type { ModelPools, PoolMember, PoolName } from "../../../../db/queue";
import { useIsPhone } from "../../../../design/use-is-phone";
import {
  type Provider,
  ProviderMark,
} from "../../../../design/worker-provider";
import {
  BUILDER_POOLS,
  changePool,
  DEFAULT_POOLS,
  type PoolChange,
  poolProblem,
  startingEffort,
} from "../../../../queue/pools";
import { eligibleInPool } from "../../../../queue/selection";
import { Balance, type PoolRoute, type ProviderRoom } from "./balance";
import styles from "./settings.module.css";

export interface ModelRow {
  readonly id: string;
  readonly instance: string;
  readonly name: string;
  readonly provider: Provider;
  readonly efforts: readonly string[];
  readonly available: boolean;
  readonly left?: number;
}

export interface SettingsPress {
  setWorkers: (workers: number) => Promise<string | null>;
  activatePools: () => Promise<string | null>;
  editPool: (pool: PoolName, edit: Edit) => Promise<string | null>;
}

const WORKER_MIN = 1;
const WORKER_MAX = 8;
const PLACES = Array.from({ length: WORKER_MAX }, (_, place) => place + 1);

function Workers({
  workers,
  busy,
  usesFleet,
  save,
}: {
  workers: number;
  busy: number;
  usesFleet: boolean;
  save: SettingsPress["setWorkers"];
}) {
  const [value, show] = useOptimistic(workers);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const adjust = (by: number) => {
    const count = value + by;
    start(async () => {
      show(count);
      setError(await save(count));
    });
  };
  return (
    <section aria-label="Parallel workers">
      <div className={styles.workers} aria-busy={pending}>
        <div>
          <h3>At once</h3>
          <div className={styles.places} aria-hidden="true">
            {PLACES.map((place) => (
              <span key={place} data-filled={place <= value} />
            ))}
          </div>
          <p className="ls-help">{busy} working now</p>
        </div>
        <div className={styles.stepper}>
          <Button
            size="md"
            variant="ghost"
            className={styles.step}
            aria-label="Fewer workers"
            disabled={pending || value <= WORKER_MIN}
            onClick={() => adjust(-1)}
          >
            −
          </Button>
          <output aria-label="Worker limit">{value}</output>
          <IconButton
            size="md"
            icon="plus"
            variant="ghost"
            label="More workers"
            disabled={pending || value >= WORKER_MAX}
            onClick={() => adjust(1)}
          />
        </div>
      </div>
      <p className={styles.workerHelp}>
        {usesFleet ? "Applies to the primary machine. " : ""}
        Running workers keep going.
        {usesFleet && (
          <>
            {" "}
            Set other limits on <TextLink href="/machines">Machines</TextLink>.
          </>
        )}
      </p>
      {error && (
        <div role="alert">
          <InlineAlert tone="warning">{error}</InlineAlert>
        </div>
      )}
    </section>
  );
}

const effortName = (effort: string) =>
  effort === "xhigh"
    ? "Extra high"
    : effort
      ? effort[0]?.toUpperCase() + effort.slice(1)
      : "Default effort";

function AddModel({
  models,
  disabled,
  onPick,
}: {
  models: readonly ModelRow[];
  disabled: boolean;
  onPick: (model: ModelRow) => void;
}) {
  const isPhone = useIsPhone();
  const [open, setOpen] = useState(false);
  const items = models.map((model) => ({
    label: model.name,
    description: model.provider.name,
    lead: <ProviderMark provider={model.provider} />,
    onSelect: () => onPick(model),
  }));
  const button = {
    size: "sm",
    icon: "plus",
    disabled: disabled || items.length === 0,
  } as const;
  return isPhone ? (
    <>
      <Button {...button} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Add a model
      </Button>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Add a model"
        items={items}
      />
    </>
  ) : (
    <DropdownMenu
      items={items}
      trigger={<Button {...button}>Add a model</Button>}
    />
  );
}

const defaultOrder = (pool: PoolName, shown: readonly PoolMember[]) =>
  shown.length === DEFAULT_POOLS[pool].length &&
  DEFAULT_POOLS[pool].every(
    ({ model, effort }, index) =>
      shown[index]?.model === model && shown[index]?.effort === effort,
  );

type Edit = PoolChange | { kind: "reset" };

function ModelEditor({
  row,
  member,
  eligible,
  pool,
  edit,
  canMoveUp,
  canMoveDown,
}: {
  row: ModelRow;
  member: PoolMember;
  eligible: readonly ModelRow[];
  pool: PoolName;
  edit: (change: Edit) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const named = eligible.filter(({ instance }) => instance === row.instance);
  const alternatives = eligible.filter(({ id }) => id !== row.id);
  const providers = Array.from(
    new Map(
      [row, ...alternatives].map(({ instance, provider }) => [
        instance,
        provider,
      ]),
    ),
  );
  const options = [row, ...named.filter(({ id }) => id !== row.id)];
  const name = `${row.name} (${row.provider.name})`;
  const efforts = Array.from(new Set([member.effort, ...row.efforts]));
  const replace = (model?: ModelRow) => {
    if (model && model.id !== row.id) {
      edit({
        kind: "replace",
        model: row.id,
        withModel: model.id,
        effort: startingEffort(pool, model),
      });
    }
  };
  return (
    <div className={styles.editor}>
      <div className={styles.modelSelect}>
        <span className={styles.fieldLabel}>Model</span>
        <Select
          aria-label={`Model for ${name}`}
          value={row.id}
          options={options.map((model) => ({
            value: model.id,
            label: model.name,
            lead: <ProviderMark provider={model.provider} />,
          }))}
          onChange={(id) => replace(options.find((model) => model.id === id))}
        />
      </div>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>Provider</span>
        <Select
          aria-label={`Provider for ${name}`}
          value={row.instance}
          options={providers.map(([instance, provider]) => ({
            value: instance,
            label: provider.name,
            lead: <ProviderMark provider={provider} />,
          }))}
          onChange={(id) =>
            replace(alternatives.find(({ instance }) => instance === id))
          }
        />
      </div>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>Effort</span>
        {row.efforts.length > 0 ? (
          <Select
            aria-label={`Effort for ${name}`}
            options={efforts.map((value) => ({
              value,
              label: effortName(value),
            }))}
            value={member.effort}
            onChange={(effort) =>
              edit({ kind: "effort", model: row.id, effort })
            }
          />
        ) : (
          <span className={styles.editorEffort}>
            {effortName(member.effort)}
          </span>
        )}
      </div>
      <div className={styles.rowActions}>
        <IconButton
          size="sm"
          icon="arrow-up"
          label={`Move ${name} up`}
          disabled={!canMoveUp}
          onClick={() => edit({ kind: "move", model: row.id, to: "up" })}
        />
        <IconButton
          size="sm"
          icon="arrow-down"
          label={`Move ${name} down`}
          disabled={!canMoveDown}
          onClick={() => edit({ kind: "move", model: row.id, to: "down" })}
        />
        <Button
          size="sm"
          variant="ghost"
          icon="trash"
          aria-label={`Remove ${name}`}
          onClick={() => edit({ kind: "remove", model: row.id })}
        >
          Remove
        </Button>
      </div>
    </div>
  );
}

function Ranked({
  pool,
  members,
  models,
  route,
  save,
}: {
  pool: PoolName;
  members: readonly PoolMember[];
  models: readonly ModelRow[];
  route?: PoolRoute;
  save: SettingsPress["editPool"];
}) {
  const [opened, open] = useState<string>();
  const [error, showError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [said, say] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const dragging = useRef<string | undefined>(undefined);
  const focusGrip = useRef<string | undefined>(undefined);
  const byId = new Map(models.map((model) => [model.id, model]));
  const more = models.filter(
    ({ id, available }) =>
      available &&
      eligibleInPool(id, pool) &&
      !members.some(({ model }) => model === id),
  );

  useEffect(() => {
    if (pending || !focusGrip.current) return;
    const grip = [
      ...(list.current?.querySelectorAll<HTMLButtonElement>("[data-grip]") ??
        []),
    ].find(({ dataset }) => dataset.grip === focusGrip.current);
    focusGrip.current = undefined;
    grip?.focus({ preventScroll: true });
  }, [pending]);

  function edit(change: Edit) {
    if (pending) return;
    const after =
      change.kind === "reset"
        ? DEFAULT_POOLS[pool]
        : changePool(members, change);
    const problem = poolProblem(pool, after);
    showError(problem ?? null);
    if (problem || after === members) return;

    start(async () => {
      const error = await save(pool, change);
      showError(error);
      if (error) return;
      if (change.kind === "replace") open(change.withModel);
      if (change.kind === "reset") open(undefined);
      if (change.kind === "move" || change.kind === "reorder") {
        const rank = after.findIndex(({ model }) => model === change.model) + 1;
        say(
          `${byId.get(change.model)?.name} is number ${rank} of ${after.length}.`,
        );
      }
    });
  }

  const builds = BUILDER_POOLS.some((name) => name === pool);
  return (
    <section
      className={styles.ranked}
      aria-label={`${pool} ${builds ? "builders" : "reviewers"}`}
    >
      <h3>
        {pool} {builds ? "builders" : "reviewers"}
      </h3>
      <p className="ls-help">
        {route?.reason === "headroom"
          ? "The next model's family has the most usage left per day until reset. Your order breaks ties."
          : route?.reason === "order"
            ? "The queue has no reset times for eligible models. It uses the first available model in your order."
            : "The queue compares usage left per day until reset. Your order breaks ties."}
        {builds
          ? " Retries can go to a different provider."
          : " The reviewer depends on who built the task."}
      </p>
      <ol ref={list} className={styles.rows} aria-busy={pending}>
        {members.map((member, index) => {
          const row = byId.get(member.model);
          if (!row) return null;
          const isOpen = opened === row.id;
          const canMoveUp = index > 0;
          const canMoveDown = index + 1 < members.length;
          const grip = {
            draggable: !pending,
            onDragStart: () => {
              dragging.current = row.id;
            },
            onDragEnd: () => {
              dragging.current = undefined;
            },
            onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
              const to =
                event.key === "ArrowUp"
                  ? "up"
                  : event.key === "ArrowDown"
                    ? "down"
                    : undefined;
              if (!to) return;
              event.preventDefault();
              if (pending || !(to === "up" ? canMoveUp : canMoveDown)) return;
              focusGrip.current = row.id;
              edit({ kind: "move", model: row.id, to });
            },
          };
          return (
            <li
              key={row.id}
              onDragOver={(event) => {
                if (dragging.current) event.preventDefault();
              }}
              onDrop={(event) => {
                const model = dragging.current;
                if (!model || model === row.id) return;
                event.preventDefault();
                const bounds = event.currentTarget.getBoundingClientRect();
                const side =
                  event.clientY < bounds.top + bounds.height / 2
                    ? "before"
                    : "after";
                edit({ kind: "reorder", model, beside: row.id, side });
              }}
            >
              <div className={styles.entry}>
                <IconButton
                  {...grip}
                  size="sm"
                  variant="ghost"
                  icon="menu"
                  label={`Move ${row.name} (${row.provider.name}) with the arrow keys`}
                  data-grip={row.id}
                  onClick={() => open(isOpen ? undefined : row.id)}
                />
                <span className={styles.rank}>{index + 1}</span>
                <Button
                  className={styles.modelButton}
                  variant="ghost"
                  aria-expanded={isOpen}
                  onClick={() => open(isOpen ? undefined : row.id)}
                >
                  <span className={styles.modelInfo}>
                    <span className={styles.modelName}>
                      <ProviderMark provider={row.provider} />
                      <span>{row.name}</span>
                      {route?.next === row.id && (
                        <Badge tone="accent">Next</Badge>
                      )}
                      {route?.waiting.includes(row.id) && (
                        <Badge tone="warning">Waits</Badge>
                      )}
                    </span>
                    <span className={styles.caption}>
                      {row.provider.name} · {effortName(member.effort)}
                    </span>
                  </span>
                  {row.left !== undefined && (
                    <span className={styles.caption}>{row.left}% left</span>
                  )}
                  <Icon
                    name={isOpen ? "chevron-down" : "chevron-right"}
                    size={14}
                  />
                </Button>
              </div>
              {isOpen && (
                <ModelEditor
                  row={row}
                  member={member}
                  eligible={more}
                  pool={pool}
                  canMoveUp={canMoveUp}
                  canMoveDown={canMoveDown}
                  edit={edit}
                />
              )}
            </li>
          );
        })}
      </ol>
      <p className="ls-sr" role="status">
        {said}
      </p>
      {error && (
        <div role="alert">
          <InlineAlert tone="warning">{error}</InlineAlert>
        </div>
      )}
      <div className={styles.poolActions}>
        <AddModel
          models={more}
          disabled={pending}
          onPick={(model) =>
            edit({
              kind: "add",
              model: model.id,
              effort: startingEffort(pool, model),
            })
          }
        />
        {!defaultOrder(pool, members) && (
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => edit({ kind: "reset" })}
          >
            Reset to default
          </Button>
        )}
      </div>
      <p className="ls-help">
        A proposed change would try the first eligible model in your order that
        is on or behind pace. If all are ahead, it would use the one with the
        most room left.
      </p>
    </section>
  );
}

export function QueueControls({
  workers,
  busy,
  usesFleet,
  pools,
  models,
  previews,
  providers,
  usingPools,
  press,
}: {
  workers: number;
  busy: number;
  usesFleet: boolean;
  pools: ModelPools;
  models: readonly ModelRow[];
  previews: readonly { build: PoolRoute; reviews: readonly PoolRoute[] }[];
  providers: readonly ProviderRoom[];
  usingPools: boolean;
  press: SettingsPress;
}) {
  const [pool, setPool] = useState<PoolName>("Standard");
  const [builder, setBuilder] = useState<PoolName>("Standard");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const preview = previews.find(({ build }) => build.pool === builder);
  const routes = [
    ...previews.map(({ build }) => build),
    ...(preview?.reviews ?? []),
  ];
  function select(name: PoolName) {
    setPool(name);
    if (previews.some(({ build }) => build.pool === name)) setBuilder(name);
  }
  return (
    <div className={styles.columns}>
      <div className={styles.summary}>
        <p className="ls-help">Changes save automatically.</p>
        <Workers
          workers={workers}
          busy={busy}
          usesFleet={usesFleet}
          save={press.setWorkers}
        />
        {!usingPools && (
          <InlineAlert
            tone="info"
            actions={
              <Button
                size="sm"
                disabled={pending}
                onClick={() =>
                  start(async () => setError(await press.activatePools()))
                }
              >
                Use these pools
              </Button>
            }
          >
            The diagram shows your current queue. The pools below are defaults.
            Use them as shown, or edit a pool to apply all five with your
            change.
          </InlineAlert>
        )}
        {error && (
          <div role="alert">
            <InlineAlert tone="warning">{error}</InlineAlert>
          </div>
        )}
        <Balance
          models={models}
          routes={routes}
          providers={providers}
          reviewFrom={preview?.build.next ? builder : undefined}
          pool={pool}
          select={select}
        />
      </div>
      <Ranked
        key={pool}
        save={press.editPool}
        pool={pool}
        members={pools[pool]}
        models={models}
        route={
          usingPools ? routes.find((route) => route.pool === pool) : undefined
        }
      />
    </div>
  );
}
