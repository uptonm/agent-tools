import {
  Badge,
  Button,
  Card,
  InlineCode,
  ListRow,
  SectionHeader,
  TextLink,
} from "@agent-tools/design-kit";
import { latestDrain } from "../../../../db/drains";
import { machineSlots } from "../../../../machines/capacity";
import { workerMachinePage } from "../../../../machines/on-machines";
import {
  availability,
  type WorkerPlaces,
} from "../../../../machines/worker-machines";
import { taskRunModels } from "../../../../queue/task-detail";
import { systemName } from "../../../../server/system-name";
import { Name } from "../../../untrusted";
import {
  actionsFor,
  Checkpoints,
  Model,
  type Models,
  Slots,
  stateOf,
  status,
} from "../machine-display";
import { HISTORY_MINUTES, resourceReadings } from "../resource-readings";
import { Resources } from "../resources";
import { WorkControls } from "../work-controls";
import styles from "./detail.module.css";
import { DrainTimeline } from "./drain-timeline";

export async function WorkerDetail({
  machine,
  fleet,
  userId,
}: {
  machine: WorkerPlaces;
  fleet: WorkerPlaces[];
  userId: string;
}) {
  const [readings, offered, drain] = await Promise.all([
    resourceReadings(
      userId,
      fleet.filter(({ name }) => name === machine.name),
      HISTORY_MINUTES,
    ),
    taskRunModels(userId, [
      ...new Set(
        [...machine.work, ...machine.reported].flatMap(({ model }) =>
          model ? [model] : [],
        ),
      ),
    ]),
    machine.drain ?? latestDrain(userId, machine.id),
  ]);
  const models = new Map(offered.map((model) => [model.id, model]));
  const state = stateOf(machine);
  const [label, tone] = status[state];
  return (
    <>
      <header className={styles.heading}>
        <div>
          <h1 className="ls-h1">
            <Name text={machine.name} isWhole />
          </h1>
          <p className={styles.meta}>
            {machine.system ? systemName(machine.system) : "T3 Code"} ·{" "}
            <InlineCode>{machine.id}</InlineCode>
          </p>
        </div>
        <div className={styles.controls}>
          <Badge tone={tone}>
            {state === "unavailable" ? availability(machine) : label}
          </Badge>
          <WorkControls
            environment={machine.id}
            name={machine.name}
            actions={actionsFor(machine)}
          />
        </div>
      </header>
      <div className={styles.impact}>
        <Capacity machine={machine} fleet={fleet} />
        <Card className={styles.panel}>
          <div className={styles.resourceTitle}>
            <h2 className={styles.label}>Resource history</h2>
            {readings.has(machine.id) && (
              <span className={styles.meta}>Last {HISTORY_MINUTES} min</span>
            )}
          </div>
          <Resources readings={readings.get(machine.id)} history />
        </Card>
      </div>
      <div className={styles.records}>
        <Workers machine={machine} models={models} />
        <DrainTimeline machine={machine} drain={drain} />
        <section aria-label="Scheduled runs">
          <SectionHeader title="Scheduled runs" />
          <Card>
            <p className={styles.meta}>
              Scheduled and event run history isn’t available in Machines yet.
            </p>
          </Card>
        </section>
        <Card className={styles.access}>
          <div>
            <h2>Machine access</h2>
            <p className={styles.meta}>
              {machine.primary
                ? "Manage this sign-in from the T3 Code connector."
                : "To remove this linked destination, unlink it in T3 Code."}
            </p>
          </div>
          <Button href="/connectors/t3-code" size="sm">
            Manage T3 Code
          </Button>
        </Card>
      </div>
    </>
  );
}

function Capacity({
  machine,
  fleet,
}: {
  machine: WorkerPlaces;
  fleet: WorkerPlaces[];
}) {
  const { free, extra, accepting } = machineSlots(machine);
  const targets = fleet
    .filter(({ id }) => id !== machine.id)
    .map((target) => ({ target, free: machineSlots(target).free }))
    .filter(({ free }) => free > 0);
  return (
    <Card className={styles.panel}>
      <h2 className={styles.label}>Capacity impact</h2>
      <p className={styles.places}>
        {free} {free === 1 ? "place" : "places"} open here
      </p>
      <div className={styles.summary}>
        <Slots machine={machine} />
        <Checkpoints machine={machine} />
        {extra > 0 && (
          <span className={styles.meta}>
            {extra} {extra === 1 ? "worker" : "workers"} over capacity
          </span>
        )}
      </div>
      {accepting && (
        <p className={styles.meta}>This machine accepts new work.</p>
      )}
      {targets.length > 0 ? (
        <div>
          <p className={styles.meta}>
            {accepting ? "New work can also run on" : "New work can run on"}
          </p>
          <ul className={styles.targets}>
            {targets.map(({ target, free }) => (
              <li key={target.id}>
                <TextLink href={workerMachinePage(target)}>
                  <Name text={target.name} isWhole />
                </TextLink>
                <strong>{free} free</strong>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        !accepting && (
          <p className={styles.meta}>
            No other worker machine has a free place. New work waits.
          </p>
        )
      )}
    </Card>
  );
}

function Workers({
  machine,
  models,
}: {
  machine: WorkerPlaces;
  models: Models;
}) {
  const { reported, unreportedWork, timedOut, drain } = machine;
  const monitors = drain?.report?.monitors ?? [];
  const incomplete = drain && (drain.report?.unavailable ?? true);
  const any = reported.length > 0 || unreportedWork.length > 0;
  return (
    <section aria-label="Workers">
      <SectionHeader title="Workers" />
      <Card flush className={styles.workers}>
        {incomplete && (
          <ListRow
            title="Worker inventory incomplete"
            subtitle="Check the machine’s connection before disconnecting."
          />
        )}
        {reported.map(({ key, name, model, state, reason, branch, commit }) => {
          const waiting = state === "waiting";
          const saved = state === "checkpoint";
          const stuck = timedOut && !waiting && !saved;
          return (
            <ListRow
              key={key}
              title={<Name text={name} isWhole />}
              subtitle={
                <div className={styles.workerNotes}>
                  {model && <Model model={model} models={models} />}
                  <span>
                    {stuck && "Stuck · "}
                    {reason}
                  </span>
                  {branch && commit && (
                    <span>
                      <InlineCode>{branch}</InlineCode> at{" "}
                      <InlineCode>{commit}</InlineCode>
                    </span>
                  )}
                </div>
              }
              trail={
                <Badge
                  tone={
                    saved
                      ? "success"
                      : stuck
                        ? "danger"
                        : waiting
                          ? "neutral"
                          : "warning"
                  }
                >
                  {saved
                    ? "Saved"
                    : stuck
                      ? "Timed out"
                      : waiting
                        ? "Waiting"
                        : state === "unresolved"
                          ? "Unconfirmed"
                          : "Saving"}
                </Badge>
              }
            />
          );
        })}
        {unreportedWork.map(({ key, name, model, starting }) => (
          <ListRow
            key={key}
            title={<Name text={name} isWhole />}
            subtitle={<Model model={model} models={models} />}
            trail={
              <Badge tone={timedOut ? "danger" : "neutral"}>
                {timedOut ? "Timed out" : starting ? "Starting" : "Running"}
              </Badge>
            }
          />
        ))}
        {!drain &&
          machine.waiting.map((task) => (
            <ListRow
              key={task}
              title={<Name text={task} />}
              trail={<Badge tone="neutral">Waiting</Badge>}
            />
          ))}
        {!drain &&
          machine.checkpointed.map(({ task, branch, commit }) => (
            <ListRow
              key={task}
              title={<Name text={task} />}
              subtitle={
                branch &&
                commit && (
                  <span>
                    <InlineCode>{branch}</InlineCode> at{" "}
                    <InlineCode>{commit}</InlineCode>
                  </span>
                )
              }
              trail={<Badge tone="success">Saved</Badge>}
            />
          ))}
        {!any &&
          !incomplete &&
          machine.waiting.length === 0 &&
          machine.checkpointed.length === 0 && (
            <ListRow
              title="No workers running"
              trail={<Badge tone="neutral">Idle</Badge>}
            />
          )}
      </Card>
      {monitors.length > 0 && (
        <div className={styles.monitors}>
          <h3>Re-arm after reconnecting</h3>
          <ul>
            {monitors.map((monitor) => (
              <li key={monitor}>
                <Name text={monitor} isWhole />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
