import {
  Badge,
  Card,
  Icon,
  InlineAlert,
  SectionHeader,
  TextLink,
} from "@agent-tools/design-kit";
import {
  ProviderMark,
  taskModelName,
  taskModelProvider,
} from "../../../design/worker-provider";
import { fleetCapacity, machineSlots } from "../../../machines/capacity";
import {
  availability,
  type WorkerPlaces,
} from "../../../machines/worker-machines";
import { systemName } from "../../../server/system-name";
import { workersOf } from "../../../workers";
import type { WorkerModel } from "../../../workers/workers";
import { Name } from "../../untrusted";
import styles from "./fleet.module.css";
import { pageOf } from "./on-machines";
import { type Reading, resourceReadings } from "./resource-readings";
import { Resources } from "./resources";
import { WorkControls } from "./work-controls";

type Models = ReadonlyMap<string, WorkerModel>;
type State =
  | "accepting"
  | "cordoned"
  | "draining"
  | "timed-out"
  | "drained"
  | "unavailable";

const status = {
  accepting: ["Accepting work", "success"],
  cordoned: ["Cordoned", "neutral"],
  draining: ["Draining", "warning"],
  "timed-out": ["Drain timed out", "danger"],
  drained: ["Drained", "info"],
  unavailable: ["Unavailable", "neutral"],
} as const;

function stateOf(machine: WorkerPlaces): State {
  if (machineSlots(machine).accepting) return "accepting";
  if (machine.timedOut) return "timed-out";
  if (machine.draining)
    return availability(machine) === "Drained" ? "drained" : "draining";
  return machine.cordoned ? "cordoned" : "unavailable";
}

const machinePage = ({ id, name }: WorkerPlaces) =>
  pageOf(name, { environment: id });

function MachineLink({ machine }: { machine: WorkerPlaces }) {
  return (
    <TextLink href={machinePage(machine)}>
      <Name text={machine.name} isWhole />
    </TextLink>
  );
}

function Model({ model, models }: { model: string; models: Models }) {
  const offered = models.get(model);
  const provider = taskModelProvider(model, offered);
  return (
    <span className={styles.model}>
      <ProviderMark provider={provider} />
      <Name
        text={`${provider.name} · ${taskModelName(model, offered?.name)}`}
      />
    </span>
  );
}

function Slots({
  machine,
  isGrid = false,
}: {
  machine: WorkerPlaces;
  isGrid?: boolean;
}) {
  const { total, inUse, free, blocked, extra } = machineSlots(machine);
  if (!total) return null;
  const label = `${isGrid ? `${machine.name}. ` : ""}${inUse} in use, ${free} free, ${blocked} blocked${extra ? `, ${extra} over capacity` : ""}`;
  return (
    <span
      className={isGrid ? styles.slotGroup : styles.slots}
      data-state={stateOf(machine)}
      role="img"
      aria-label={label}
      title={label}
    >
      {Array.from({ length: total }, (_, i) => `place-${i}`).map((place, i) => (
        <i
          key={place}
          data-slot={i < inUse ? "in-use" : free > 0 ? "free" : "blocked"}
        />
      ))}
    </span>
  );
}

function Capacity({
  machines,
  capacity,
}: {
  machines: WorkerPlaces[];
  capacity: ReturnType<typeof fleetCapacity>;
}) {
  const { total, accepting, ready } = capacity;
  const summary = (
    ["cordoned", "draining", "timed-out", "drained", "unavailable"] as const
  )
    .map((state) => ({
      state,
      count: machines
        .filter((machine) => stateOf(machine) === state)
        .reduce((sum, machine) => sum + machineSlots(machine).total, 0),
    }))
    .filter(({ count }) => count > 0);
  return (
    <Card className={styles.capacity}>
      <h2 className={styles.eyebrow}>Fleet capacity</h2>
      <p className={styles.ready} data-ready={ready > 0}>
        <strong>{ready}</strong> {ready === 1 ? "place" : "places"} ready
      </p>
      <p className={styles.meta}>
        {ready} free of {accepting} accepting places · {total} total
      </p>
      {total > 0 && (
        <>
          <div className={styles.track}>
            {machines.map((machine) => (
              <Slots key={machine.id} machine={machine} isGrid />
            ))}
          </div>
          {summary.length > 0 && (
            <div className={styles.legend}>
              {summary.map(({ state, count }) => (
                <span data-state={state} key={state}>
                  <i /> <strong>{count}</strong>{" "}
                  {state === "timed-out" ? "Timed out" : status[state][0]}
                </span>
              ))}
            </div>
          )}
          <div className={styles.legend}>
            <span>
              <i data-slot="in-use" /> In use
            </span>
            <span>
              <i data-slot="free" /> Free
            </span>
            <span>
              <i data-slot="blocked" /> Blocked
            </span>
          </div>
        </>
      )}
    </Card>
  );
}

function Checkpoints({ machine }: { machine: WorkerPlaces }) {
  const counts = machine.checkpoints;
  if (!counts?.total) return null;
  return (
    <span className={styles.checkpoints}>
      <Icon name="history" size={12} /> {counts.saved} of {counts.total}{" "}
      checkpoints saved
    </span>
  );
}

function Attention({
  machine,
  readings,
  models,
}: {
  machine: WorkerPlaces;
  readings?: Reading[];
  models: Models;
}) {
  const stuck = machine.stuck ?? machine.work;
  return (
    <Card className={styles.attention}>
      <h2 className={styles.eyebrow}>
        <Icon name="alert" size={14} /> Needs you
      </h2>
      <div className={styles.decisionTitle}>
        <MachineLink machine={machine} />
        <span>Drain timed out</span>
      </div>
      <div className={styles.work}>
        {stuck.length === 0 && (
          <p className={styles.meta}>
            Couldn’t verify which workers are still running.
          </p>
        )}
        {stuck.map(({ key, name, model }) => (
          <p key={key}>
            <span>
              Stuck · <Name text={name} />
            </span>{" "}
            {model && <Model model={model} models={models} />}
          </p>
        ))}
      </div>
      <div className={styles.placeLine}>
        <Slots machine={machine} />
        <Checkpoints machine={machine} />
      </div>
      <Resources readings={readings} />
      <div className={styles.decision}>
        <p className={styles.meta}>Stays cordoned until you Undrain.</p>
        {machine.cordoned && (
          <WorkControls
            environment={machine.id}
            name={machine.name}
            actions={["Undrain"]}
          />
        )}
      </div>
    </Card>
  );
}

function WorkerRow({
  machine,
  readings,
  models,
}: {
  machine: WorkerPlaces;
  readings?: Reading[];
  models: Models;
}) {
  const state = stateOf(machine);
  const [label, tone] = status[state];
  const { extra } = machineSlots(machine);
  return (
    <article className={styles.worker}>
      <div className={styles.identity}>
        <MachineLink machine={machine} />
        <p className={styles.meta}>
          {machine.system ? systemName(machine.system) : "T3 Code"}
        </p>
      </div>
      <div className={styles.places}>
        <div className={styles.placeLine}>
          {state !== "accepting" && (
            <Badge tone={tone}>
              {state === "unavailable" ? availability(machine) : label}
            </Badge>
          )}
          <Slots machine={machine} />
        </div>
        {extra > 0 && (
          <p className={styles.meta}>
            {extra} {extra === 1 ? "worker" : "workers"} over capacity
          </p>
        )}
        <Checkpoints machine={machine} />
      </div>
      <div className={styles.work}>
        {machine.work.length === 0 && (
          <p className={styles.meta}>No queue workers running</p>
        )}
        {machine.work.map(({ key, name, model, starting }) => (
          <p key={key}>
            <span>
              <Name text={name} />
              {starting && " · Starting"}
            </span>{" "}
            <Model model={model} models={models} />
          </p>
        ))}
      </div>
      <Resources readings={readings} />
      <WorkControls
        environment={machine.id}
        name={machine.name}
        actions={
          state === "accepting"
            ? ["Cordon", "Drain"]
            : state === "cordoned"
              ? ["Drain", "Undrain"]
              : machine.cordoned &&
                  (state === "timed-out" || state === "drained")
                ? ["Undrain"]
                : state === "unavailable" && machine.capacity !== undefined
                  ? ["Cordon"]
                  : []
        }
      />
    </article>
  );
}

export async function Fleet({
  machines,
  userId,
}: {
  machines: WorkerPlaces[];
  userId: string;
}) {
  if (machines.length === 0) return null;
  const accepting = machines.filter(
    (machine) => stateOf(machine) === "accepting",
  );
  const closed = machines.filter(
    (machine) => !["accepting", "unavailable"].includes(stateOf(machine)),
  );
  const unavailable = machines.filter(
    (machine) => stateOf(machine) === "unavailable",
  );
  const ordered = [...accepting, ...closed, ...unavailable];
  const needsYou = closed.filter(
    ({ cordoned, timedOut }) => cordoned && timedOut,
  );
  const capacity = fleetCapacity(machines);
  const ids = [
    ...new Set(
      machines.flatMap(({ work, stuck }) =>
        [...work, ...(stuck ?? [])].flatMap(({ model }) =>
          model ? [model] : [],
        ),
      ),
    ),
  ];
  const [readings, offered] = await Promise.all([
    resourceReadings(userId, machines),
    ids.length > 0
      ? workersOf(userId)
          .models(ids)
          .catch(() => [])
      : [],
  ]);
  const models = new Map(offered.map((model) => [model.id, model]));
  return (
    <>
      {capacity.allCordoned && (
        <InlineAlert tone="warning" title="All worker machines are cordoned">
          New queue work waits until a machine can accept it.
        </InlineAlert>
      )}
      <div
        className={styles.lead}
        data-attention={needsYou.length > 0 || undefined}
      >
        <Capacity machines={ordered} capacity={capacity} />
        {needsYou.map((machine) => (
          <Attention
            key={machine.id}
            machine={machine}
            readings={readings.get(machine.id)}
            models={models}
          />
        ))}
      </div>
      {(
        [
          ["Accepting work", accepting],
          ["Cordoned & draining", closed],
          ["Unavailable for work", unavailable],
        ] as const
      ).map(
        ([title, group]) =>
          group.length > 0 && (
            <section key={title} aria-label={title}>
              <SectionHeader title={title} count={group.length} />
              <Card flush className={styles.group}>
                {group.map((machine) => (
                  <WorkerRow
                    key={machine.id}
                    machine={machine}
                    readings={readings.get(machine.id)}
                    models={models}
                  />
                ))}
              </Card>
            </section>
          ),
      )}
    </>
  );
}
