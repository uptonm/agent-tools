import {
  Button,
  EmptyState,
  GroupedList,
  type GroupedListProps,
  Icon,
  InlineAlert,
  ListRow,
  StatusIcon,
  TextLink,
} from "@agent-tools/design-kit";
import { Fragment, type ReactNode } from "react";
import { Page } from "../../../design/page";
import { SubmitButton } from "../../../design/submit-button";
import { availability } from "../../../machines/worker-machines";
import type {
  FinishedPlan,
  Overview,
  PlanLine,
  RunLine,
  Standing,
  TaskLine,
} from "../../../queue/overview";
import { DEFAULT_POOLS, SEED_MODELS } from "../../../queue/pools";
import { providerOf, usageKey } from "../../../queue/selection";
import { ago, agoAfter, shortDayOf } from "../../../server/time";
import { TaskLabels } from "../../task-labels";
import { Address, Name, Untrusted } from "../../untrusted";
import { linkToLinear } from "./linear-link";
import styles from "./page.module.css";
import { QueueCard, type QueuePresses, RemoveProject } from "./queue-card";

type Press = (form: FormData) => Promise<void>;

/** What the buttons do. Only the page has them, with the owner's own sign-in. */
export interface Presses extends QueuePresses {
  readonly lookAtPlan: Press;
  readonly stop: Press;
  readonly unpickProject: Press;
}

interface Props {
  readonly overview: Overview;
  readonly press?: Presses;
  /** It's in the page's address, and anybody can send the owner a link with that. So it's true too when they pressed nothing. */
  readonly notSaved?: boolean;
}

const count = (number: number, one: string, many = `${one}s`) =>
  `${number} ${number === 1 ? one : many}`;

const STANDS: Record<Standing, string> = {
  starts: "Its worker starts",
  cordoned: "Waits for an eligible machine",
  retrying: "Waits to retry its worker",
  checkpoint: "Checkpoint saved. Waits for its machine",
  works: "A worker is on it",
  handoff: "Changing builder",
  asks: "Its worker waits for your answer",
  read: "Its pull request is going back to the worker",
  merging: "Its pull request is waiting to merge",
  merged: "Merged. Waits for the checks on the main branch",
  "your merge": "Only you can merge it. Its link is in Approvals",
  "in line": "In line",
  "waiting for model": "Waiting for a model",
  blocked: "Waits for",
  "no yes": "Waits for your yes",
  "failed twice": "Failed twice. Try again or leave it, in Approvals",
  "too long": "Too long to show you, so it can't start. Shorten it in Linear",
  "not ready": "Not ready in Linear",
};

const ICONS: Record<Standing, ReactNode> = {
  starts: <StatusIcon status="progress" label="Starts" />,
  cordoned: <StatusIcon status="todo" label="Waits" />,
  retrying: <StatusIcon status="todo" label="Waits" />,
  checkpoint: <StatusIcon status="todo" label="Checkpoint saved" />,
  works: <StatusIcon status="progress" label="Works" />,
  handoff: <StatusIcon status="progress" label="Changing builder" />,
  asks: <Icon name="user" size={16} color="var(--accent)" />,
  read: <StatusIcon status="review" label="In review" />,
  merging: <StatusIcon status="review" label="In review" />,
  merged: <StatusIcon status="review" label="In review" />,
  "your merge": <Icon name="user" size={16} color="var(--accent)" />,
  "in line": <StatusIcon status="todo" label="In line" />,
  "waiting for model": <StatusIcon status="todo" label="Waiting for a model" />,
  blocked: <StatusIcon status="todo" label="Waits" />,
  "no yes": <Icon name="user" size={16} color="var(--accent)" />,
  "failed twice": <Icon name="user" size={16} color="var(--accent)" />,
  "too long": <StatusIcon status="backlog" label="Too long" />,
  "not ready": <StatusIcon status="backlog" label="Not ready" />,
};

function TaskRow({ line }: { line: TaskLine }) {
  const {
    task,
    title,
    url,
    is,
    after,
    cordonedMachines,
    labels,
    kind,
    waitingForModel,
    builder,
    reviewer,
  } = line;
  const waiting =
    waitingForModel &&
    (waitingForModel.provider && waitingForModel.resets
      ? `Waiting for ${waitingForModel.pool}. ${waitingForModel.provider} resets ${shortDayOf(new Date(waitingForModel.resets))}`
      : `Waiting for an eligible model in ${waitingForModel.pool}`);
  const reason = {
    order: "first eligible in the pool",
    headroom: "most usage left per day until reset",
    retry: "different provider for the retry",
  };
  return (
    <ListRow
      href={linkToLinear(url)}
      lead={ICONS[is]}
      id={task}
      title={<Name text={title} />}
      subtitle={
        <>
          {is === "blocked" ? (
            `${STANDS[is]} ${after.join(" and ")}`
          ) : is === "cordoned" ? (
            <>
              {STANDS.cordoned}.{" "}
              <CordonedDestinations machines={cordonedMachines} />
            </>
          ) : (
            (waiting ?? STANDS[is])
          )}
          <TaskLabels labels={labels} kind={kind} />
          {builder && (
            <div>
              {builder.pool} builder · <Name text={builder.model} /> ·{" "}
              {reason[builder.reason]}
            </div>
          )}
          {reviewer && (
            <div>
              {reviewer.pool} reviewer · <Name text={reviewer.model} /> ·{" "}
              {reason[reviewer.reason]}
            </div>
          )}
        </>
      }
    />
  );
}

function MachineNames({ machines }: { machines: readonly string[] }) {
  return machines.map((name, i) => (
    <Fragment key={name}>
      {i > 0 && ", "}
      <Name text={name} />
    </Fragment>
  ));
}

function CordonedDestinations({
  machines = [],
}: {
  machines?: readonly string[] | undefined;
}) {
  return (
    <>
      Cordoned
      {machines.length > 0 && (
        <>
          {" "}
          · <MachineNames machines={machines} />
        </>
      )}
    </>
  );
}

/**
 * A run that has a worker, or waits for the owner. Stop ends it, and its task
 * waits for a new yes. Not after its merge: that's on the main branch, and
 * the queue watches it to its end.
 */
function RunRow({ run, press }: { run: RunLine; press: Presses | undefined }) {
  const { id, task, state, isReader, model, since, update, isQuiet } = run;
  const standing = isQuiet
    ? "Hasn't reported since the reminder"
    : STANDS[state];
  return (
    <ListRow
      href={
        state === "asks" || state === "your merge" ? "/approvals" : undefined
      }
      lead={ICONS[state]}
      id={task}
      title={isReader ? `Second reader. ${standing}` : standing}
      subtitle={
        state === "cordoned" ? (
          <CordonedDestinations machines={run.cordonedMachines} />
        ) : (
          <>
            On <Name text={model} />, since {ago(since).toLowerCase()}
            {update && <Untrusted text={update} />}
          </>
        )
      }
      actions={
        press &&
        state !== "merged" && (
          <form action={press.stop}>
            <input type="hidden" name="run" value={id} />
            <SubmitButton size="sm" variant="danger" working="Stopping">
              Stop
            </SubmitButton>
          </form>
        )
      }
    />
  );
}

/** The first line: how many workers run, and whether anything needs the owner. */
function FirstLine({ overview }: { overview: Overview }) {
  const { settings, isPaused, plans = [], runs, capacityByMachine } = overview;
  const tasks = plans.flatMap(({ tasks }) => tasks);
  const of = (is: Standing) => tasks.filter((task) => task.is === is).length;
  const working = runs.filter(
    ({ state, holdsPlace }) =>
      state === "starts" ||
      state === "works" ||
      state === "handoff" ||
      holdsPlace,
  ).length;
  const answers = of("asks") + of("failed twice") + of("your merge");
  const yours = answers + of("no yes");
  const [tone, icon, title] = isPaused
    ? ([
        "warning",
        "alert",
        "Paused. Nothing starts until your agents go on",
      ] as const)
    : yours > 0
      ? ([
          "accent",
          "user",
          `${count(yours, "task waits", "tasks wait")} for you`,
        ] as const)
      : (["success", "check", "Nothing waits for you"] as const);
  return (
    <section className={styles.first} aria-label="Does anything need you">
      <span className={`${styles.mark} ${styles[tone]}`}>
        <Icon name={icon} size={16} />
      </span>
      <div className={styles.words}>
        <h2>{title}</h2>
        <p>
          {capacityByMachine.length === 0 && (
            <>
              {working} of {count(settings.workers, "worker")} busy,{" "}
            </>
          )}
          {of("in line") +
            of("blocked") +
            of("cordoned") +
            of("retrying") +
            of("checkpoint") +
            of("waiting for model")}{" "}
          in line, {of("read") + of("merging") + of("merged")} waiting for a
          merge
        </p>
        {capacityByMachine.map((machine) => (
          <p key={machine.id}>
            <Name text={machine.name} /> · {machine.busy} of {machine.capacity}{" "}
            busy · {availability(machine)}
          </p>
        ))}
      </div>
      {answers > 0 && (
        <Button href="/approvals" variant="primary">
          Open Approvals
        </Button>
      )}
    </section>
  );
}

/** A plan's tasks in the queue's order. What waits for a yes goes to Approvals, where every text is. */
function planGroup(plan: PlanLine, press: Presses | undefined) {
  const { id, name, tasks, repo, isRepoOff } = plan;
  const waiting = tasks.filter(({ is }) => is === "no yes").length;
  return {
    title: name,
    count: tasks.length,
    children: (
      <>
        {isRepoOff && (
          <div className={styles.off}>
            <InlineAlert
              tone="warning"
              title="Its repo is off"
              actions={
                <Button size="sm" href="/connectors/github">
                  Open GitHub's page
                </Button>
              }
            >
              The queue starts no work in <Address text={repo} /> until you turn
              that repo on. A worker that's on a task goes on, and its pull
              request waits.
            </InlineAlert>
          </div>
        )}
        {tasks.map((line) => (
          <TaskRow key={line.task} line={line} />
        ))}
        {tasks.length === 0 && (
          <p className={`ls-help ${styles.note}`}>It has no open tasks.</p>
        )}
        {press && (
          <div className={styles.start}>
            {waiting > 0 && !isRepoOff && (
              <form action={press.lookAtPlan}>
                <input type="hidden" name="plan" value={id} />
                <SubmitButton variant="primary" working="Opening">
                  Look at {count(waiting, "task")} and start
                </SubmitButton>
              </form>
            )}
            <RemoveProject id={id} name={name} press={press.unpickProject} />
          </div>
        )}
      </>
    ),
  };
}

/** Names and usage for the pool rows, including configured models that are offline. */
function Settings({ overview, press }: { overview: Overview; press: Presses }) {
  const { settings, models, out, remaining } = overview;
  const pools = settings.pools ?? DEFAULT_POOLS;
  const ids = new Set([
    ...Object.values(pools).flatMap((pool) => pool.map(({ model }) => model)),
    ...models.map(({ id }) => id),
  ]);
  const rows = [...ids].map((id) => {
    const offered = models.find((model) => model.id === id);
    const seed = SEED_MODELS.find((model) => model.id === id);
    const name = offered?.name ?? seed?.name ?? id;
    const provider = offered?.provider ?? seed?.provider ?? providerOf(id);
    const left = remaining.get(usageKey(providerOf(id)));
    return {
      id,
      name,
      provider,
      shown: <Name text={name} isWhole />,
      subtitle: (
        <>
          <Name text={provider} />
          {left !== undefined && ` · ${left}% left`}
        </>
      ),
      efforts: offered?.efforts ?? [],
      available: offered !== undefined,
      ...(out.has(id) && { backAt: out.get(id)?.toISOString() }),
    };
  });
  return (
    <QueueCard
      workers={settings.workers}
      usesFleet={overview.capacityByMachine.some((machine) => !machine.primary)}
      pools={pools}
      models={rows}
      usingPools={Boolean(settings.pools)}
      press={press}
    />
  );
}

/**
 * The plans that are finished and have left the queue: one quiet line each,
 * for a week, so that none of them vanishes without a word. The name leads to
 * the project in Linear, where its tasks are.
 */
function Finished({ plans }: { plans: readonly FinishedPlan[] }) {
  if (plans.length === 0) return null;
  return (
    <ul className={styles.finished} aria-label="Finished plans">
      {plans.map(({ id, name, url, tasks, doneAt }) => {
        const href = linkToLinear(url);
        const shown = <Name text={name} />;
        return (
          <li key={id}>
            {href ? (
              <TextLink href={href} external>
                {shown}
              </TextLink>
            ) : (
              shown
            )}
            <span>
              <span className="ls-sr">. </span>
              {count(tasks, "task")} done, {agoAfter(doneAt)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** The whole page below its header. */
export function TasksView({ overview, press, notSaved }: Props) {
  const { settings, plans, runs, finished } = overview;
  const groups: GroupedListProps["groups"] = [];
  if (runs.length > 0) {
    groups.push({
      title: "Workers",
      count: runs.length,
      children: runs.map((run) => (
        <RunRow key={run.id} run={run} press={press} />
      )),
    });
  }
  for (const plan of plans ?? []) groups.push(planGroup(plan, press));
  return (
    <Page>
      {notSaved && (
        <div className={styles.alert}>
          <InlineAlert tone="warning">
            If you just pressed something, that didn't work, and nothing
            changed.
          </InlineAlert>
        </div>
      )}
      <FirstLine overview={overview} />
      {overview.cordonedMachines.length > 0 && (
        <div className={styles.alert}>
          <InlineAlert
            tone="warning"
            title="Queued work waits while worker machines are cordoned"
            actions={
              <Button size="sm" href="/machines">
                Open Machines
              </Button>
            }
          >
            <MachineNames machines={overview.cordonedMachines} />
          </InlineAlert>
        </div>
      )}
      {plans === undefined && settings.projects.length > 0 && (
        <div className={styles.alert}>
          <InlineAlert tone="warning" title="Linear can't be read right now">
            The queue starts nothing until it can. Connect Linear on the
            Connectors page.
          </InlineAlert>
        </div>
      )}
      {groups.length > 0 ? (
        <div className={styles.rows}>
          <GroupedList groups={groups} />
        </div>
      ) : (
        <EmptyState icon="checklist" title="No plan yet">
          Ask an agent to start a plan. Its tasks wait for your approval.
        </EmptyState>
      )}
      <Finished plans={finished} />
      {press && (
        <div className={styles.queue}>
          <Settings overview={overview} press={press} />
        </div>
      )}
    </Page>
  );
}
