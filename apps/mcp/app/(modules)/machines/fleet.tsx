import {
  Badge,
  Card,
  Icon,
  InlineAlert,
  TextLink,
} from "@agent-tools/design-kit";
import { fleetCapacity, machineSlots } from "../../../machines/capacity";
import { workerMachinePage } from "../../../machines/on-machines";
import {
  availability,
  type WorkerPlaces,
} from "../../../machines/worker-machines";
import { taskRunModels } from "../../../queue/task-detail";
import { systemName } from "../../../server/system-name";
import { Name } from "../../untrusted";
import type { MachineEntry } from "./directory";
import styles from "./fleet.module.css";
import {
  actionsFor,
  Checkpoints,
  Model,
  type Models,
  Slots,
  stateOf,
  status,
} from "./machine-display";
import { type Reading, resourceReadings } from "./resource-readings";
import { Resources } from "./resources";
import { WorkControls } from "./work-controls";

function MachineLink({ machine }: { machine: WorkerPlaces }) {
  return (
    <TextLink href={workerMachinePage(machine)}>
      <Name text={machine.name} isWhole />
    </TextLink>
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
        {accepting} accepting · {total} total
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
  const { extra, free, total } = machineSlots(machine);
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
          {total > 0 && (
            <span className={styles.meta}>
              {free} free of {total}
            </span>
          )}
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
        actions={actionsFor(machine)}
      />
    </article>
  );
}

export async function fleetOf({
  machines,
  userId,
}: {
  machines: WorkerPlaces[];
  userId: string;
}) {
  if (machines.length === 0) return { summary: null, entries: [] };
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
    taskRunModels(userId, ids),
  ]);
  const models = new Map(offered.map((model) => [model.id, model]));
  const summary = (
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
    </>
  );
  const entries: MachineEntry[] = (
    [
      ["Accepting work", accepting],
      ["Cordoned & draining", closed],
      ["Unavailable for work", unavailable],
    ] as const
  ).flatMap(([group, members]) =>
    members.map((machine) => ({
      group,
      type: "worker" as const,
      name: machine.name,
      system: machine.system ? systemName(machine.system) : "T3 Code",
      status:
        stateOf(machine) === "unavailable"
          ? `Unavailable ${availability(machine)}`
          : status[stateOf(machine)][0],
      row: (
        <WorkerRow
          key={machine.id}
          machine={machine}
          readings={readings.get(machine.id)}
          models={models}
        />
      ),
    })),
  );
  return { entries, summary };
}
