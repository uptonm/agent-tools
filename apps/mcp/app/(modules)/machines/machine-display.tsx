import { Icon } from "@agent-tools/design-kit";
import {
  ProviderMark,
  taskModelName,
  taskModelProvider,
} from "../../../design/worker-provider";
import { machineSlots } from "../../../machines/capacity";
import {
  availability,
  type WorkerPlaces,
} from "../../../machines/worker-machines";
import type { taskRunModels } from "../../../queue/task-detail";
import { Name } from "../../untrusted";
import styles from "./fleet.module.css";
import type { WorkAction } from "./work-controls";

export type Models = ReadonlyMap<
  string,
  Awaited<ReturnType<typeof taskRunModels>>[number]
>;
type State =
  | "accepting"
  | "cordoned"
  | "draining"
  | "timed-out"
  | "drained"
  | "unavailable";

export const status = {
  accepting: ["Accepting work", "success"],
  cordoned: ["Cordoned", "neutral"],
  draining: ["Draining", "warning"],
  "timed-out": ["Drain timed out", "danger"],
  drained: ["Drained", "info"],
  unavailable: ["Unavailable", "neutral"],
} as const;

export function stateOf(machine: WorkerPlaces): State {
  if (machineSlots(machine).accepting) return "accepting";
  if (machine.timedOut) return "timed-out";
  if (machine.draining)
    return availability(machine) === "Drained" ? "drained" : "draining";
  return machine.cordoned ? "cordoned" : "unavailable";
}

export function Model({ model, models }: { model: string; models: Models }) {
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

export function Slots({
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

export function Checkpoints({ machine }: { machine: WorkerPlaces }) {
  const counts = machine.checkpoints;
  if (!counts?.total) return null;
  return (
    <span className={styles.checkpoints}>
      <Icon name="history" size={12} /> {counts.saved} of {counts.total}{" "}
      checkpoints saved
    </span>
  );
}

export function actionsFor(machine: WorkerPlaces): WorkAction[] {
  switch (stateOf(machine)) {
    case "accepting":
      return ["Cordon", "Drain"];
    case "cordoned":
      return ["Drain", "Undrain"];
    case "timed-out":
    case "drained":
      return machine.cordoned ? ["Undrain"] : [];
    case "unavailable":
      return machine.capacity === undefined ? [] : ["Cordon"];
    default:
      return [];
  }
}
