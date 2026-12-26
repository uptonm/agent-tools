import {
  Button,
  Card,
  EmptyState,
  Icon,
  InlineAlert,
  ListRow,
  StatusIcon,
  TextLink,
} from "@agent-tools/design-kit";
import type {
  TaskListCursors,
  TaskListIssue,
  TaskListResult,
} from "@agent-tools/linear/tasks";
import type { ReactNode } from "react";
import { OneOf } from "../../../design/one-of";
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
import { ago, agoAfter } from "../../../server/time";
import { Address, Name, Untrusted } from "../../untrusted";
import { linkToLinear } from "./linear-link";
import styles from "./page.module.css";
import { QueueCard, type QueuePresses, RemoveProject } from "./queue-card";
import { TaskTab } from "./task-controls";
import controls from "./task-controls.module.css";
import {
  CordonedDestinations,
  LinearNumber,
  MachineNames,
  TaskList,
  TaskModel,
  tasksAddress,
} from "./task-list";
import type { Filter } from "./task-tree";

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
  readonly list?: TaskListResult;
  readonly filter?: Filter;
  readonly find?: string;
  readonly after?: TaskListCursors;
  readonly searchShortened?: boolean;
  readonly cursorInvalid?: boolean;
  readonly showNow?: boolean;
  readonly listUnavailable?: boolean;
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

/**
 * A run that has a worker, or waits for the owner. Stop ends it, and its task
 * waits for a new yes. Not after its merge: that's on the main branch, and
 * the queue watches it to its end.
 */
function RunRow({
  run,
  press,
  task,
  checks,
}: {
  run: RunLine;
  press: Presses | undefined;
  task?: TaskListIssue | TaskLine;
  checks?: boolean;
}) {
  const { id, state, isReader, model, since, update, isQuiet } = run;
  const role = isReader ? "Reviewer" : "Builder";
  const standing = isQuiet
    ? "Hasn't reported since the reminder"
    : STANDS[state];
  const words = isReader
    ? "Second reader"
    : state === "read"
      ? "In review"
      : state === "merging"
        ? "Checks running"
        : state === "merged"
          ? "Main branch checks"
          : standing;
  const waitsForOwner = state === "asks" || state === "your merge";
  return (
    <ListRow
      lead={ICONS[state]}
      title={
        checks ? (
          <span className={styles.checkLine}>
            {task ? <LinearNumber task={run.task} url={task.url} /> : run.task}
            <span>{words}</span>
          </span>
        ) : task ? (
          <>
            <LinearNumber task={run.task} url={task.url} />{" "}
            <Name text={task.title} isWhole />
          </>
        ) : (
          run.task
        )
      }
      subtitle={
        checks ? undefined : (
          <>
            {role} ·{" "}
            {waitsForOwner ? (
              <TextLink href="/approvals">
                {state === "asks" ? "Answer" : "Read it"}
              </TextLink>
            ) : state === "cordoned" ? (
              <CordonedDestinations machines={run.cordonedMachines} />
            ) : (
              <TaskModel model={model} />
            )}
            {" · "}
            {ago(since).toLowerCase()}
            {!waitsForOwner && state !== "cordoned" && (
              <span> · {standing}</span>
            )}
            {update && <Untrusted text={update} />}
          </>
        )
      }
      actions={
        press &&
        state !== "merged" &&
        state !== "handoff" && (
          <form action={press.stop}>
            <input type="hidden" name="run" value={id} />
            <SubmitButton
              size="sm"
              variant="ghost"
              className={styles.action}
              keepSize
              aria-label={`Stop task for ${run.task}`}
            >
              Stop task
            </SubmitButton>
          </form>
        )
      }
    />
  );
}

/** The first line: how many workers run, and whether anything needs the owner. */
function FirstLine({
  overview,
  yours,
  busy,
  next,
  checks,
  merges,
  children,
}: {
  overview: Overview;
  yours: number;
  busy: number;
  next: number;
  checks: number;
  merges: number;
  children?: ReactNode;
}) {
  const { settings, isPaused, plans, capacityByMachine } = overview;
  const unavailable = !plans && settings.projects.length > 0;
  const [tone, icon, title] = isPaused
    ? ([
        "warning",
        "alert",
        "Paused. Nothing starts until your agents go on",
      ] as const)
    : unavailable
      ? (["warning", "alert", "Plan tasks unavailable"] as const)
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
              {busy} of {count(settings.workers, "worker")} busy,{" "}
            </>
          )}
          {unavailable ? "Next unavailable" : `${next} in line`}, {checks} in
          review and checks, {merges} waiting for your merge
        </p>
        {capacityByMachine.map((machine) => (
          <p key={machine.id}>
            <Name text={machine.name} /> · {machine.busy} of {machine.capacity}{" "}
            busy · {availability(machine)}
          </p>
        ))}
      </div>
      {yours > 0 && <div className={styles.attention}>{children}</div>}
    </section>
  );
}

const waitingForApproval = ({ tasks }: PlanLine) =>
  tasks.filter(({ is, needsApproval }) => needsApproval ?? is === "no yes");

function PlanReview({
  id,
  waiting,
  action,
  className,
}: {
  id: string;
  waiting: number;
  action: Press;
  className?: string;
}) {
  return (
    <form action={action} className={className}>
      <input type="hidden" name="plan" value={id} />
      <SubmitButton size="sm" className={styles.action} keepSize>
        Look at {count(waiting, "task")} and start
      </SubmitButton>
    </form>
  );
}

/** A plan's tasks in the queue's order. What waits for a yes goes to Approvals, where every text is. */
function planNotice(plan: PlanLine, done: number, press: Presses | undefined) {
  const { id, name, tasks, repo, isRepoOff } = plan;
  const waiting = waitingForApproval(plan).length;
  return (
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
            The queue starts and merges nothing in <Address text={repo} /> until
            you turn that repo on. A worker that's on a task goes on, and its
            pull request waits.
          </InlineAlert>
        </div>
      )}
      {tasks.length === 0 && (
        <p className={`ls-help ${styles.note}`}>It has no open queue tasks.</p>
      )}
      {(done > 0 || tasks.length > 0) && (
        <p className={`ls-help ${styles.note}`}>
          {done} done by queue, {count(tasks.length, "open queue task")}
        </p>
      )}
      {press && (
        <div className={styles.start}>
          {waiting > 0 && !isRepoOff && (
            <PlanReview id={id} waiting={waiting} action={press.lookAtPlan} />
          )}
          <RemoveProject id={id} name={name} press={press.unpickProject} />
        </div>
      )}
    </>
  );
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

function attentionOf({ plans = [], runs }: Overview) {
  const byNumber = new Map(
    plans.flatMap(({ tasks }) =>
      tasks.map(({ task, issueId }) => [task, issueId] as const),
    ),
  );
  const keyOf = ({ task, issueId }: { task: string; issueId?: string }) =>
    issueId ?? byNumber.get(task) ?? task;
  const waiting = runs.filter(
    ({ state }) => state === "asks" || state === "your merge",
  );
  const shown = new Set(waiting.map(keyOf));
  const failed = plans.flatMap(({ tasks }) =>
    tasks.filter(
      (task) => task.is === "failed twice" && !shown.has(keyOf(task)),
    ),
  );
  const toReview = plans
    .map((plan) => {
      const tasks = waitingForApproval(plan);
      for (const task of tasks) shown.add(keyOf(task));
      return { plan, waiting: tasks.length };
    })
    .filter(({ waiting }) => waiting > 0);
  for (const task of failed) shown.add(keyOf(task));
  return { waiting, failed, toReview, yours: shown.size, keyOf };
}

function Now({
  overview,
  press,
  issues,
  attention,
}: {
  overview: Overview;
  press: Presses | undefined;
  issues: readonly TaskListIssue[];
  attention: ReturnType<typeof attentionOf>;
}) {
  const { plans = [], runs, heldPlans, pickupHasMore } = overview;
  const tasks = new Map<string, TaskListIssue | TaskLine>(
    plans.flatMap((plan) =>
      plan.tasks.map((task) => [task.issueId, task] as const),
    ),
  );
  for (const issue of issues) {
    tasks.set(issue.id, issue);
    tasks.set(issue.identifier, issue);
  }
  const checking = ({ state }: RunLine) =>
    state === "read" || state === "merging" || state === "merged";
  const workers = runs.filter(
    ({ state }) =>
      state === "starts" ||
      state === "works" ||
      state === "handoff" ||
      state === "cordoned" ||
      state === "retrying" ||
      state === "checkpoint",
  );
  const busy = workers.filter(
    ({ state, holdsPlace }) =>
      state === "starts" ||
      state === "works" ||
      state === "handoff" ||
      holdsPlace,
  ).length;
  const roles = [
    { label: "Builders", members: workers.filter(({ isReader }) => !isReader) },
    { label: "Reviewers", members: workers.filter(({ isReader }) => isReader) },
  ];
  const { waiting, failed, toReview, yours, keyOf } = attention;
  const checks = runs.filter(checking);
  const active = new Set(runs.map(keyOf));
  const next = plans
    .filter(({ id, isRepoOff }) => !isRepoOff && !heldPlans.has(id))
    .flatMap(({ tasks }) =>
      tasks.flatMap((task) =>
        task.queueOrder !== undefined &&
        task.is === "in line" &&
        !active.has(keyOf(task))
          ? [{ ...task, queueOrder: task.queueOrder }]
          : [],
      ),
    )
    .toSorted((one, other) => one.queueOrder - other.queueOrder);
  return (
    <>
      <FirstLine
        overview={overview}
        yours={yours}
        busy={busy}
        next={next.length}
        checks={checks.length}
        merges={waiting.filter(({ state }) => state === "your merge").length}
      >
        {waiting.map((run) => (
          <RunRow
            key={run.id}
            run={run}
            press={press}
            task={tasks.get(keyOf(run))}
          />
        ))}
        {failed.map(({ task, title, url }) => (
          <ListRow
            key={task}
            lead={ICONS["failed twice"]}
            title={
              <>
                <LinearNumber task={task} url={url} />{" "}
                <Name text={title} isWhole />
              </>
            }
            subtitle={
              <TextLink href="/approvals">
                Failed twice. Try again or leave it.
              </TextLink>
            }
          />
        ))}
        {toReview.map(({ plan: { id, name, isRepoOff }, waiting }) => (
          <div key={id} className={styles.planWaiting}>
            <ListRow
              lead={ICONS["no yes"]}
              title={<Name text={name} isWhole />}
              subtitle={`${count(waiting, "task")} to review`}
              actions={
                isRepoOff ? (
                  <TextLink href="/connectors/github">Turn repo on</TextLink>
                ) : press ? (
                  <PlanReview
                    id={id}
                    waiting={waiting}
                    action={press.lookAtPlan}
                  />
                ) : undefined
              }
            />
          </div>
        ))}
        {(waiting.length > 0 || failed.length > 0) && (
          <TextLink href="/approvals">Open Approvals</TextLink>
        )}
      </FirstLine>
      {roles
        .filter(({ members }) => members.length > 0)
        .map(({ label, members }) => (
          <section key={label} aria-label={label} className={styles.nowGroup}>
            <h2>{label}</h2>
            {members.map((run) => (
              <Card flush key={run.id}>
                <RunRow run={run} press={press} task={tasks.get(keyOf(run))} />
              </Card>
            ))}
          </section>
        ))}
      {checks.length > 0 && (
        <section aria-label="Review and checks" className={styles.nowGroup}>
          <h2>Review and checks</h2>
          {checks.map((run) => (
            <RunRow
              key={run.id}
              run={run}
              press={press}
              task={tasks.get(keyOf(run))}
              checks
            />
          ))}
        </section>
      )}
      {(next.length > 0 || pickupHasMore) && (
        <section aria-label="Next" className={styles.nowGroup}>
          <h2>Next</h2>
          {overview.isPaused && (
            <p className="ls-help">When the queue resumes</p>
          )}
          {pickupHasMore && (
            <InlineAlert tone="info">
              The queue checks the first 250 open queue tasks in enabled repos.
              More tasks are outside this window.
            </InlineAlert>
          )}
          {next.map(({ task, title, url }) => (
            <ListRow
              key={task}
              lead={ICONS["in line"]}
              title={
                <>
                  <LinearNumber task={task} url={url} />{" "}
                  <Name text={title} isWhole />
                </>
              }
            />
          ))}
        </section>
      )}
    </>
  );
}

/** The whole page below its header. */
export function TasksView({
  overview,
  press,
  notSaved,
  list,
  filter = "open",
  find = "",
  after = {},
  searchShortened,
  cursorInvalid,
  showNow = false,
  listUnavailable,
}: Props) {
  const { settings, plans, finished } = overview;
  const attention = attentionOf(overview);
  return (
    <Page isWide>
      {notSaved && (
        <div className={styles.alert}>
          <InlineAlert tone="warning">
            If you just pressed something, that didn't work, and nothing
            changed.
          </InlineAlert>
        </div>
      )}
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
      {(listUnavailable ||
        (plans === undefined && settings.projects.length > 0)) && (
        <div className={styles.alert}>
          <InlineAlert tone="warning" title="Linear can't be read right now">
            Reconnect Linear on the Connectors page to see the latest tasks.
          </InlineAlert>
        </div>
      )}
      <nav className={styles.switch} aria-label="Tasks or Now">
        <div className={controls.segments}>
          <TaskTab
            href={tasksAddress(filter, find, false, after)}
            current={!showNow}
          >
            Tasks
          </TaskTab>
          <TaskTab
            href={tasksAddress(filter, find, true, after)}
            current={showNow}
            count={attention.yours || undefined}
            countLabel={
              !plans && settings.projects.length > 0
                ? "known waiting"
                : "waiting"
            }
            attention
          >
            Now
          </TaskTab>
        </div>
      </nav>
      <OneOf>
        <div className={styles.layout} data-now={showNow}>
          <section aria-label="Tasks list" className={styles.list}>
            {list || plans?.length || find || cursorInvalid ? (
              <TaskList
                list={list}
                plans={plans ?? []}
                runs={overview.runs}
                filter={filter}
                find={find}
                after={after}
                searchShortened={searchShortened}
                cursorInvalid={cursorInvalid}
                planNotice={(plan) =>
                  planNotice(plan, overview.done.get(plan.id) ?? 0, press)
                }
              />
            ) : listUnavailable ? (
              <EmptyState icon="checklist" title="Tasks unavailable">
                Try again once Linear can be read.
              </EmptyState>
            ) : (
              <EmptyState icon="checklist" title="No plan yet">
                Ask an agent to start a plan. Its tasks wait for your approval.
              </EmptyState>
            )}
            {(filter === "done" || filter === "all") &&
              (overview.finishedUnavailable ? (
                <InlineAlert tone="warning">
                  Finished plans could not be checked in Linear.
                </InlineAlert>
              ) : (
                <Finished plans={finished} />
              ))}
          </section>
          <aside aria-label="Now" className={styles.now}>
            <Now
              overview={overview}
              press={press}
              issues={list?.issues ?? []}
              attention={attention}
            />
          </aside>
        </div>
      </OneOf>
      {press && (
        <div className={styles.queue} id="queue-settings" tabIndex={-1}>
          <Settings overview={overview} press={press} />
        </div>
      )}
    </Page>
  );
}
