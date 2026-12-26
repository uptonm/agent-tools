import {
  Badge,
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
import { effortOf } from "../../../queue/effort";
import type {
  FinishedPlan,
  Overview,
  PlanLine,
  RunLine,
  Standing,
  TaskLine,
} from "../../../queue/overview";
import { ago, agoAfter } from "../../../server/time";
import { Address, Name } from "../../untrusted";
import { linkToLinear } from "./linear-link";
import styles from "./page.module.css";
import { QueueCard, type QueuePresses } from "./queue-card";
import { LinearNumber, TaskList, tasksAddress } from "./task-list";
import type { Filter } from "./task-tree";

type Press = (form: FormData) => Promise<void>;

/** What the buttons do. Only the page has them, with the owner's own sign-in. */
export interface Presses extends QueuePresses {
  readonly lookAtPlan: Press;
  readonly stop: Press;
}

interface Props {
  readonly overview: Overview;
  /** The repos that are on, as owner/name, for a project that's added. Undefined when nobody knows. */
  readonly repos?: readonly string[];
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
  works: "A worker is on it",
  asks: "Its worker waits for your answer",
  read: "A second reader reads its pull request",
  merging: "Waits for its checks. Then the queue merges it",
  merged: "Merged. Waits for the checks on the main branch",
  "your merge": "Only you can merge it. Its link is in Approvals",
  "in line": "In line",
  blocked: "Waits for",
  "no yes": "Waits for your yes",
  "failed twice": "Failed twice. Try again or leave it, in Approvals",
  "too long": "Too long to show you, so it can't start. Shorten it in Linear",
  "not ready": "Not ready in Linear",
};

const ICONS: Record<Standing, ReactNode> = {
  starts: <StatusIcon status="progress" label="Starts" />,
  works: <StatusIcon status="progress" label="Works" />,
  asks: <Icon name="user" size={16} color="var(--accent)" />,
  read: <StatusIcon status="review" label="In review" />,
  merging: <StatusIcon status="review" label="In review" />,
  merged: <StatusIcon status="review" label="In review" />,
  "your merge": <Icon name="user" size={16} color="var(--accent)" />,
  "in line": <StatusIcon status="todo" label="In line" />,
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
  const { id, state, isReader, model, since } = run;
  const role = isReader ? "Reviewer" : "Builder";
  const words = isReader
    ? "Second reader"
    : state === "read"
      ? "In review"
      : state === "merging"
        ? "Checks running"
        : state === "merged"
          ? "Main branch checks"
          : STANDS[state];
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
            ) : (
              <Name text={model} />
            )}
            {" · "}
            {ago(since).toLowerCase()}
          </>
        )
      }
      actions={
        press &&
        state !== "merged" && (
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
  const { settings, isPaused, plans } = overview;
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
          {busy} of {count(settings.workers, "worker")} busy,{" "}
          {unavailable ? "Next unavailable" : `${next} in line`}, {checks} in
          review and checks, {merges} waiting for your merge
        </p>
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
function planNotice(plan: PlanLine, press: Presses | undefined) {
  const { id, tasks, repo, isRepoOff } = plan;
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
      {waiting > 0 && press && !isRepoOff && (
        <PlanReview
          id={id}
          waiting={waiting}
          action={press.lookAtPlan}
          className={styles.start}
        />
      )}
    </>
  );
}

/** What has or waits for a worker, a reader or a merge. */
const UNDER_WAY: readonly Standing[] = [
  ...(["starts", "works", "asks"] as const),
  ...(["read", "merging", "merged", "your merge"] as const),
];

/** Label each source separately. A task finished by the queue can be reopened in Linear. */
function progressOf(open: readonly TaskLine[], done: number) {
  const all = open.length + done;
  if (all === 0) return { stage: "backlog", words: "No tasks yet" } as const;
  const isUnderWay = done > 0 || open.some(({ is }) => UNDER_WAY.includes(is));
  const stage = open.length === 0 ? "done" : isUnderWay ? "progress" : "todo";
  return {
    stage,
    words: `${done} done by queue, ${open.length} open queue tasks`,
  } as const;
}

/** What the owner sets, as the card shows it. A name that isn't ours is marked on the way. */
function Settings({
  overview,
  repos,
  press,
}: {
  overview: Overview;
  repos: readonly string[] | undefined;
  press: Presses;
}) {
  const { settings, models, projects, plans, out, done } = overview;
  const rows = settings.models.map((id) => {
    // While nobody can say what it offers, it's only its ID.
    const model = models?.find((model) => model.id === id);
    const name = model?.name ?? id;
    return {
      // With its provider where only the name is said, because two of them can have a model with the same name.
      ...{ id, name: model ? `${name} (${model.provider})` : name },
      shown: <Name text={name} />,
      ...(model && { provider: <Name text={model.provider} /> }),
      ...{ efforts: model?.efforts ?? [], effort: effortOf(settings, id) },
      ...(out.has(id) && { backAt: out.get(id)?.toISOString() }),
    };
  });
  const picked = settings.projects.map(({ id, name, repo }) => {
    const tasks = plans?.find((plan) => plan.id === id)?.tasks;
    return {
      ...{ id, name, shown: <Name text={name} /> },
      repo: <Address text={repo} />,
      ...(tasks && { progress: progressOf(tasks, done.get(id) ?? 0) }),
    };
  });
  return (
    <QueueCard
      workers={settings.workers}
      models={rows}
      moreModels={models?.filter(({ id }) => !settings.models.includes(id))}
      projects={picked}
      moreProjects={projects?.filter(
        ({ id }) => !settings.projects.some((picked) => picked.id === id),
      )}
      repos={repos}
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
    ({ state }) => state === "starts" || state === "works",
  );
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
        busy={workers.length}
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
  repos,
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
      {(listUnavailable ||
        (plans === undefined && settings.projects.length > 0)) && (
        <div className={styles.alert}>
          <InlineAlert tone="warning" title="Linear can't be read right now">
            Reconnect Linear on the Connectors page to see the latest tasks.
          </InlineAlert>
        </div>
      )}
      <nav className={styles.switch} aria-label="Tasks or Now">
        <Button
          href={tasksAddress(filter, find, false, after)}
          aria-current={!showNow ? "page" : undefined}
          size="sm"
        >
          Tasks
        </Button>
        <Button
          href={tasksAddress(filter, find, true, after)}
          aria-current={showNow ? "page" : undefined}
          size="sm"
        >
          Now{" "}
          {attention.yours > 0 && (
            <Badge>
              {attention.yours}
              {!plans && settings.projects.length > 0 ? " known" : ""} waiting
            </Badge>
          )}
        </Button>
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
                planNotice={(plan) => planNotice(plan, press)}
              />
            ) : listUnavailable ? (
              <EmptyState icon="checklist" title="Tasks unavailable">
                Try again once Linear can be read.
              </EmptyState>
            ) : (
              <EmptyState icon="checklist" title="No plan yet">
                Add a project below. Its tasks start once you said yes to them.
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
          <Settings overview={overview} repos={repos} press={press} />
        </div>
      )}
    </Page>
  );
}
