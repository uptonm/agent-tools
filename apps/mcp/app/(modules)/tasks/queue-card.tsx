"use client";

import {
  Badge,
  BottomSheet,
  Button,
  DropdownMenu,
  IconButton,
  InlineAlert,
  ListRow,
  Select,
} from "@agent-tools/design-kit";
import {
  type ReactNode,
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import type { ModelPools, PoolMember, PoolName } from "../../../db/queue";
import { Over } from "../../../design/over";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import { useIsPhone } from "../../../design/use-is-phone";
import {
  BUILDER_POOLS,
  changePool,
  type PoolChange,
  poolProblem,
  REVIEWER_POOLS,
  startingEffort,
} from "../../../queue/pools";
import { eligibleInPool } from "../../../queue/selection";
import styles from "./queue-card.module.css";

type Press = (form: FormData) => Promise<void>;

export interface QueuePresses {
  readonly setWorkers: Press;
  readonly activatePools: Press;
  readonly editPool: (
    pool: PoolName,
    change: PoolChange,
  ) => Promise<string | null>;
}

export interface ModelRow {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  readonly efforts: readonly string[];
  readonly shown: ReactNode;
  readonly subtitle: ReactNode;
  readonly available: boolean;
  readonly backAt?: string;
}

interface Props {
  readonly workers: number;
  readonly usesFleet?: boolean;
  readonly pools: ModelPools;
  readonly models: readonly ModelRow[];
  readonly usingPools: boolean;
  readonly press: QueuePresses;
}

const formOf = (values: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
};

function Part({
  title,
  help,
  nested,
  side,
  children,
}: {
  title: string;
  help?: string;
  nested?: boolean;
  /** Its one control, on the line of its title. */
  side?: ReactNode;
  children?: ReactNode;
}) {
  const id = useId();
  const Heading = nested ? "h4" : "h3";
  return (
    <section className={styles.part} aria-labelledby={id}>
      <div className={styles.head}>
        <div className={styles.about}>
          <Heading id={id}>{title}</Heading>
          {help && <p className="ls-help">{help}</p>}
        </div>
        {side}
      </div>
      {children}
    </section>
  );
}

const WORKERS = ["1", "2", "3", "4", "5", "6", "7", "8"];

function Workers({
  workers,
  press,
  usesFleet,
}: {
  workers: number;
  press: Press;
  usesFleet: boolean;
}) {
  const [shown, show] = useOptimistic(String(workers));
  const [isSaving, save] = useTransition();
  return (
    <Part
      title={usesFleet ? "Primary machine capacity" : "At once"}
      help={
        usesFleet
          ? "Set capacity for other workers on Machines."
          : "How many tasks run at the same time. The others wait in line."
      }
      side={
        <div className={styles.number} aria-busy={isSaving}>
          <Select
            aria-label={usesFleet ? "Primary machine capacity" : "At once"}
            options={WORKERS}
            value={shown}
            onChange={(value) =>
              save(async () => {
                show(value);
                await press(formOf({ workers: value }));
              })
            }
          />
        </div>
      }
    />
  );
}

/** What T3 Code's own pages call them. */
const effortName = (effort: string) =>
  effort === "xhigh"
    ? "Extra high"
    : effort.charAt(0).toUpperCase() + effort.slice(1);

const noChange = () => () => {};

/** "3 PM", and "Dec 27, 3 PM" on another day, by this device's clock. */
function clockOf(time: string): string {
  const at = new Date(time);
  const hour = at
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(":00", "");
  if (at.toDateString() === new Date().toDateString()) return hour;
  const day = at.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  return `${day}, ${hour}`;
}

/** Until when, once the page runs on the owner's device: the site doesn't know their clock. */
function OutOfUsage({ backAt }: { backAt: string }) {
  const until = useSyncExternalStore(
    noChange,
    () => clockOf(backAt),
    () => undefined,
  );
  return (
    <Badge tone="warning">
      {until ? `Out of usage until ${until}` : "Out of usage"}
    </Badge>
  );
}

function Effort({
  name,
  efforts,
  effort,
  onPick,
}: {
  name: string;
  efforts: readonly string[];
  effort: string;
  onPick: (effort: string) => void;
}) {
  const label = effort ? effortName(effort) : "Its own default";
  if (efforts.length === 0) {
    return <span className={styles.effort}>{label}</span>;
  }
  const options = efforts.map((value) => ({ value, label: effortName(value) }));
  if (!efforts.includes(effort)) options.unshift({ value: effort, label });
  return (
    <div className={styles.effort}>
      <Select
        aria-label={`Effort of ${name}`}
        options={options}
        value={effort}
        onChange={onPick}
      />
    </div>
  );
}

function AddModel({
  models,
  onPick,
}: {
  models: readonly ModelRow[];
  onPick: (model: ModelRow) => void;
}) {
  const isPhone = useIsPhone();
  const [isOpen, setIsOpen] = useState(false);
  const items = models.map((model) => ({
    label: model.name,
    description: model.provider,
    onSelect: () => onPick(model),
  }));
  const button = { size: "sm", icon: "plus" } as const;
  if (!isPhone) {
    return (
      <DropdownMenu
        align="end"
        items={items}
        trigger={
          <Button {...button} disabled={items.length === 0}>
            Add a model
          </Button>
        }
      />
    );
  }
  return (
    <>
      <Button
        {...button}
        aria-haspopup="dialog"
        disabled={items.length === 0}
        onClick={() => setIsOpen(true)}
      >
        Add a model
      </Button>
      <BottomSheet
        open={isOpen}
        onClose={() => setIsOpen(false)}
        title="Add a model"
        description="It goes last in this pool."
        items={items}
      />
    </>
  );
}

/** One row of the model order, with keyboard controls shared by every pool. */
function ModelOrderRow({
  row,
  at,
  last,
  effort,
  edit,
}: {
  row: ModelRow;
  at: number;
  last: boolean;
  effort: string;
  edit: (change: PoolChange) => void;
}) {
  const { id: model, shown, subtitle, backAt, efforts, provider } = row;
  const name = `${row.name} (${provider})`;
  return (
    <ListRow
      two
      lead={<span className={styles.place}>{at + 1}</span>}
      title={shown}
      subtitle={subtitle}
      trail={backAt && <OutOfUsage backAt={backAt} />}
      actions={
        <>
          <span className={styles.below} />
          <Effort
            name={name}
            efforts={efforts}
            effort={effort}
            onPick={(effort) => edit({ kind: "effort", model, effort })}
          />
          <div className={styles.presses}>
            {(["up", "down"] as const).map((to) => (
              <IconButton
                key={to}
                size="sm"
                icon={`arrow-${to}`}
                label={`Move ${name} ${to}`}
                disabled={to === "up" ? at === 0 : last}
                data-press={to}
                data-model={model}
                onClick={() => edit({ kind: "move", model, to })}
              />
            ))}
          </div>
          <div className={styles.presses}>
            <IconButton
              size="sm"
              icon="x"
              label={`Remove ${name}`}
              data-press="remove"
              data-model={model}
              onClick={() => edit({ kind: "remove", model })}
            />
          </div>
        </>
      }
    />
  );
}

function Models({
  pool,
  members,
  models,
  press,
}: {
  pool: PoolName;
  members: readonly PoolMember[];
  models: readonly ModelRow[];
  press: QueuePresses["editPool"];
}) {
  const [shown, change] = useOptimistic(members, changePool);
  const [isSaving, save] = useTransition();
  const [error, showError] = useState<string | null>(null);
  const [said, say] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const pressed = useRef<{ id: string; press: string } | undefined>(undefined);
  const order = shown.map(({ model }) => model).join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: a row that moves loses the focus, so restore it after the order changes.
  useEffect(() => {
    const { id, press } = pressed.current ?? {};
    pressed.current = undefined;
    if (id === undefined) return;
    const buttons = [
      ...(list.current?.querySelectorAll<HTMLButtonElement>(
        "button[data-press]",
      ) ?? []),
    ].filter((button) => button.dataset.model === id && !button.disabled);
    const next =
      buttons.find((button) => button.dataset.press === press) ?? buttons[0];
    next?.focus();
  }, [order]);

  const byId = new Map(models.map((model) => [model.id, model]));
  const more = models.filter(
    ({ id, available }) =>
      available &&
      eligibleInPool(id, pool) &&
      !shown.some(({ model }) => model === id),
  );
  function edit(edit: PoolChange) {
    const next = changePool(shown, edit);
    const problem = poolProblem(pool, next);
    showError(problem ?? null);
    if (problem || next === shown) return;

    const name = byId.get(edit.model)?.name ?? edit.model;
    if (edit.kind === "move") {
      const place = next.findIndex(({ model }) => model === edit.model);
      pressed.current = { id: edit.model, press: edit.to };
      say(`${name} is number ${place + 1} of ${next.length} now.`);
    }
    if (edit.kind === "remove") {
      const at = shown.findIndex(({ model }) => model === edit.model);
      const near = shown[at + 1] ?? shown[at - 1];
      if (near) pressed.current = { id: near.model, press: "remove" };
      say(`${name} is out of the pool.`);
    }
    save(async () => {
      change(edit);
      const error = await press(pool, edit);
      if (error) showError(error);
    });
  }

  return (
    <Part
      title={pool}
      nested
      side={
        <AddModel
          models={more}
          onPick={(model) =>
            edit({
              kind: "add",
              model: model.id,
              effort: startingEffort(pool, model),
            })
          }
        />
      }
    >
      <ol ref={list} className={styles.rows} aria-busy={isSaving}>
        {shown.map(({ model, effort }, at) => {
          const row = byId.get(model);
          if (!row) return null;
          return (
            <li key={model}>
              <ModelOrderRow
                row={row}
                at={at}
                last={at === shown.length - 1}
                effort={effort}
                edit={edit}
              />
            </li>
          );
        })}
      </ol>
      <p className="ls-sr" role="status">
        {said}
      </p>
      <div role="alert">
        {error && <InlineAlert tone="warning">{error}</InlineAlert>}
      </div>
    </Part>
  );
}

/** Asks first, because the owner's yes to its tasks goes with it. */
export function RemoveProject({
  id,
  name,
  press,
}: {
  id: string;
  name: string;
  press: Press;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Remove ${name} from the queue`}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        Remove from queue
      </Button>
      {isOpen && (
        <form action={press}>
          <input type="hidden" name="project" value={id} />
          <Over
            title={`Remove ${name} from the queue?`}
            description="Your yes to its tasks is taken back. If you add it again, each task needs a new yes. A worker that's on a task goes on, and tasks that wait for a merge stop."
            onClose={close}
            buttons={
              <>
                <Button size="lg" onClick={close}>
                  Keep it
                </Button>
                <SubmitButton
                  size="lg"
                  variant="danger-solid"
                  working="Removing…"
                >
                  Remove project
                </SubmitButton>
              </>
            }
          />
        </form>
      )}
    </>
  );
}

export function QueueCard({
  workers,
  usesFleet = false,
  pools,
  models,
  usingPools,
  press,
}: Props) {
  return (
    <TitledCard title="Queue settings" flush>
      <Workers
        workers={workers}
        press={press.setWorkers}
        usesFleet={usesFleet}
      />
      {!usingPools && (
        <div className={styles.preference}>
          <InlineAlert
            tone="info"
            actions={
              <form action={press.activatePools}>
                <SubmitButton size="sm" working="Applying">
                  Use these pools
                </SubmitButton>
              </form>
            }
          >
            Use these pools as shown, or edit a pool to apply all five with your
            change.
          </InlineAlert>
        </div>
      )}
      <p className={`ls-help ${styles.preference}`}>
        The order breaks ties when models have the same usage headroom.
      </p>
      <div className={styles.poolGroup}>
        <h3>Builders</h3>
        {BUILDER_POOLS.map((pool) => (
          <Models
            key={pool}
            pool={pool}
            members={pools[pool]}
            models={models}
            press={press.editPool}
          />
        ))}
      </div>
      <div className={styles.poolGroup}>
        <h3>Reviewers</h3>
        {REVIEWER_POOLS.map((pool) => (
          <Models
            key={pool}
            pool={pool}
            members={pools[pool]}
            models={models}
            press={press.editPool}
          />
        ))}
      </div>
    </TitledCard>
  );
}
