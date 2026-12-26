import {
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  InlineAlert,
  StatusIcon,
  TextField,
  TextLink,
} from "@agent-tools/design-kit";
import {
  type TaskListCursors,
  type TaskListIssue,
  type TaskListResult,
  taskIdentifierPrefix,
} from "@agent-tools/linear/tasks";
import { type CSSProperties, Fragment, type ReactNode } from "react";
import {
  ProviderMark,
  taskModelName,
  taskModelProvider,
} from "../../../design/worker-provider";
import type {
  Overview,
  PlanLine,
  RunLine,
  Standing,
  TaskLine,
} from "../../../queue/overview";
import { shortDayOf } from "../../../server/time";
import { TaskLabels } from "../../task-labels";
import { Name } from "../../untrusted";
import { linkToLinear } from "./linear-link";
import { taskAddress } from "./task-address";
import { TaskTab } from "./task-controls";
import controls from "./task-controls.module.css";
import { TaskHeaders } from "./task-headers";
import styles from "./task-list.module.css";
import {
  type Branch,
  type Filter,
  filters,
  type ListedIssue,
  matching,
  matchingCount,
  type Progress,
  sumProgress,
  treeOf,
} from "./task-tree";

export const statusText: Record<Standing, string> = {
  starts: "Starting",
  cordoned: "Waits for an eligible machine",
  retrying: "Waits to retry its worker",
  checkpoint: "Checkpoint saved. Waits for its machine",
  handoff: "Changing builder",
  "waiting for model": "Waiting for a model",
  works: "Building",
  asks: "Waits for your answer",
  read: "In review",
  merging: "Checks running",
  merged: "Main branch checks",
  "your merge": "Needs your merge",
  "in line": "In line",
  blocked: "Waits for",
  "no yes": "Waits for your yes",
  "failed twice": "Failed twice",
  "too long": "Text is too long",
  "not ready": "Not ready",
};

const statusMark = {
  starts: "progress",
  cordoned: "todo",
  retrying: "todo",
  checkpoint: "todo",
  handoff: "progress",
  "waiting for model": "todo",
  works: "progress",
  asks: "progress",
  read: "review",
  merging: "review",
  merged: "review",
  "your merge": "review",
  "in line": "todo",
  blocked: "todo",
  "no yes": "todo",
  "failed twice": "todo",
  "too long": "backlog",
  "not ready": "backlog",
} as const satisfies Record<Standing, string>;

const types = {
  Project: { icon: "folder", color: "var(--warning)" },
  Epic: { icon: "layers", color: "var(--orange)" },
  Task: { icon: "checklist", color: "var(--info)" },
  Idea: { icon: "bulb", color: "var(--violet)" },
  Spike: { icon: "search", color: "var(--teal)" },
} as const;

export function TypeChip({ kind }: { kind: keyof typeof types }) {
  const { icon, color } = types[kind];
  return (
    <span
      className={styles.type}
      data-kind={kind}
      style={{ "--type-color": color } as CSSProperties}
    >
      <Icon name={icon} size={12} />
      {kind}
    </span>
  );
}

function Ring({ done, total }: Progress) {
  return (
    <span
      aria-hidden="true"
      className={styles.ring}
      style={
        { "--done": `${total ? (done / total) * 100 : 0}%` } as CSSProperties
      }
    />
  );
}

const progressText = ({ done, total }: Progress, partial: boolean) =>
  `${done} of ${total}${partial ? " loaded" : ""} done`;

export function LinearNumber({ task, url }: { task: string; url: string }) {
  const href = linkToLinear(url);
  return (
    <span className={styles.number}>
      {href ? (
        <TextLink href={href} tone="quiet">
          {task}
        </TextLink>
      ) : (
        task
      )}
    </span>
  );
}

function difficultyOf(labels: TaskListIssue["labels"]) {
  return ["Hard", "Standard", "Light"].find((difficulty) =>
    labels.some(
      ({ name, parent }) =>
        name === difficulty && parent?.name === "Difficulty",
    ),
  );
}

type RowStatus = Pick<TaskLine, "is" | "after"> &
  Partial<
    Pick<
      TaskLine,
      "cordonedMachines" | "labels" | "waitingForModel" | "builder" | "reviewer"
    >
  >;

export function MachineNames({ machines }: { machines: readonly string[] }) {
  return machines.map((name, i) => (
    <Fragment key={name}>
      {i > 0 && ", "}
      <Name text={name} />
    </Fragment>
  ));
}

export function CordonedDestinations({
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

const reasons = {
  order: "first eligible in the pool",
  headroom: "most usage left per day until reset",
  retry: "different provider for the retry",
};

export type TaskModelInfo = Overview["models"][number];

export function TaskModel({
  model,
  offered,
}: {
  model: string;
  offered?: TaskModelInfo;
}) {
  return (
    <span className={styles.model}>
      <ProviderMark provider={taskModelProvider(model, offered)} named />
      <Name text={taskModelName(model, offered?.name)} isWhole />
    </span>
  );
}

function ModelChoices({
  builder,
  reviewer,
  models,
}: RowStatus & { models: ReadonlyMap<string, TaskModelInfo> }) {
  return (
    <>
      {builder && (
        <span className={styles.modelChoice}>
          {builder.pool} builder ·{" "}
          <TaskModel
            model={builder.model}
            offered={models.get(builder.model)}
          />{" "}
          · {reasons[builder.reason]}
        </span>
      )}
      {reviewer && (
        <span className={styles.modelChoice}>
          {reviewer.pool} reviewer ·{" "}
          <TaskModel
            model={reviewer.model}
            offered={models.get(reviewer.model)}
          />{" "}
          · {reasons[reviewer.reason]}
        </span>
      )}
    </>
  );
}

function Row({
  branch,
  line,
  models,
  partial,
  listAddress,
}: {
  branch: Branch;
  listAddress: string;
  line?: RowStatus;
  models: ReadonlyMap<string, TaskModelInfo>;
  partial: boolean;
}) {
  const { issue, kind, progress } = branch;
  const state = line?.is;
  const status = state
    ? statusMark[state]
    : issue.state === "completed"
      ? "done"
      : issue.closed
        ? "canceled"
        : issue.state === "started"
          ? "progress"
          : issue.state === "unstarted"
            ? "todo"
            : "backlog";
  const waiting = line?.waitingForModel;
  const modelWait =
    waiting &&
    (waiting.provider && waiting.resets
      ? `Waiting for ${waiting.pool}. ${waiting.provider} resets ${shortDayOf(new Date(waiting.resets))}`
      : `Waiting for an eligible model in ${waiting.pool}`);
  const standing =
    state === "blocked"
      ? `Waits for ${line?.after.join(" and ")}`
      : state
        ? (modelWait ?? statusText[state])
        : issue.state === "completed"
          ? "Done"
          : issue.closed
            ? "Closed"
            : issue.state === "started"
              ? "In progress"
              : issue.state === "unstarted"
                ? "To do"
                : "Backlog";
  const difficulty = difficultyOf(issue.labels);
  const sensitive = issue.labels.some(
    ({ name, parent }) => name === "Sensitive" && parent === null,
  );
  const approval =
    state === "asks"
      ? "Answer"
      : state === "your merge"
        ? "Read it"
        : undefined;
  return (
    <span className={styles.content}>
      <span className={styles.title} title={issue.title}>
        <TextLink href={taskAddress(issue.id, listAddress)} tone="quiet">
          <Name text={issue.title} isWhole />
        </TextLink>
      </span>
      <span className={styles.meta}>
        <span className={styles.identity}>
          <TypeChip kind={kind} />
          <LinearNumber task={issue.identifier} url={issue.url} />
        </span>
        {kind === "Epic" ? (
          <span className={styles.progress}>
            {!partial && <Ring {...progress} />}
            {progressText(progress, partial)}
          </span>
        ) : (
          <span className={styles.standing} data-state={state}>
            <StatusIcon size={14} status={status} />
            <span>
              {standing}
              {state === "cordoned" && (
                <>
                  . <CordonedDestinations machines={line?.cordonedMachines} />
                </>
              )}
            </span>
          </span>
        )}
        {kind !== "Epic" && (
          <span className={styles.labels}>
            {line?.labels ? (
              <TaskLabels labels={line.labels} showUnlabeled={false} />
            ) : difficulty || sensitive ? (
              <>
                <Badge>{difficulty ?? "Standard"}</Badge>
                <Badge tone={sensitive ? "danger" : "neutral"}>
                  {sensitive ? "Sensitive" : "Routine"}
                </Badge>
              </>
            ) : issue.detailsUnavailable || issue.labelsUnavailable ? (
              <Badge>Labels unavailable</Badge>
            ) : null}
          </span>
        )}
        {approval && (
          <Button
            href="/approvals"
            size="sm"
            variant="ghost"
            aria-label={`${approval} for ${issue.identifier}`}
          >
            {approval}
          </Button>
        )}
      </span>
      {line && kind !== "Epic" && <ModelChoices {...line} models={models} />}
    </span>
  );
}

function Branches({
  branches,
  queued,
  models,
  depth,
  partial,
  listAddress,
}: {
  listAddress: string;
  branches: readonly Branch[];
  queued: ReadonlyMap<string, RowStatus>;
  models: ReadonlyMap<string, TaskModelInfo>;
  depth: number;
  partial: boolean;
}) {
  return (
    <ul
      className={`${styles.branches} ${depth > 1 ? styles.nested : ""} ${depth > 2 ? styles.deep : ""}`}
    >
      {branches.map((branch) => {
        const { issue, children } = branch;
        const line = queued.get(issue.id) ?? queued.get(issue.identifier);
        return (
          <li key={issue.id} id={`task-${issue.id}`}>
            {children.length ? (
              <details open>
                <summary
                  className={`${styles.row} ${styles.epic}`}
                  data-epic-header={depth === 1 ? true : undefined}
                >
                  <span className={styles.caret}>
                    <Icon name="chevron-right" size={12} />
                  </span>
                  <Row
                    branch={branch}
                    line={line}
                    models={models}
                    partial={partial}
                    listAddress={listAddress}
                  />
                </summary>
                <Branches
                  branches={children}
                  listAddress={listAddress}
                  queued={queued}
                  models={models}
                  depth={depth + 1}
                  partial={partial}
                />
              </details>
            ) : (
              <div
                className={styles.row}
                data-attention={
                  line?.is === "asks" ||
                  line?.is === "your merge" ||
                  line?.is === "failed twice"
                }
              >
                <Row
                  branch={branch}
                  line={line}
                  models={models}
                  partial={partial}
                  listAddress={listAddress}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const fallbackIssues = (plans: readonly PlanLine[]): ListedIssue[] =>
  plans.flatMap(({ id, name, tasks }) =>
    tasks.map(({ issueId, task, title, url }) => ({
      id: issueId,
      identifier: task,
      title,
      url,
      priority: 0,
      project: { id, name },
      parentId: undefined,
      state: "unstarted",
      closed: false,
      labels: [],
      detailsUnavailable: true,
    })),
  );

export function TaskList({
  list,
  plans,
  runs,
  models,
  filter,
  find,
  after,
  searchShortened,
  cursorInvalid,
  planNotice,
}: {
  list?: TaskListResult;
  plans: readonly PlanLine[];
  runs: readonly RunLine[];
  models: ReadonlyMap<string, TaskModelInfo>;
  filter: Filter;
  find: string;
  after: TaskListCursors;
  searchShortened?: boolean;
  cursorInvalid?: boolean;
  planNotice: (plan: PlanLine) => ReactNode;
}) {
  const recent = list?.issues ?? [];
  const listed = new Set(recent.map(({ identifier }) => identifier));
  const listedIds = new Set(recent.map(({ id }) => id));
  // The workspace list can leave out older issues that still wait in the queue.
  const issues = [
    ...recent,
    ...fallbackIssues(plans).filter(
      ({ identifier, id }) => !listedIds.has(id) && !listed.has(identifier),
    ),
  ];
  const groups = new Map<
    string | null,
    { name: string; issues: ListedIssue[]; plan?: PlanLine }
  >();
  const queued = new Map<string, RowStatus>();
  for (const plan of plans) {
    groups.set(plan.id, { name: plan.name, issues: [], plan });
    for (const task of plan.tasks) {
      queued.set(task.issueId, task);
      queued.set(task.task, task);
    }
  }
  // A reviewer can have a question while the builder's run is in review.
  for (const { task, state, issueId } of runs) {
    if (state === "asks" || state === "your merge") {
      const status = { ...queued.get(task), is: state, after: [] };
      const id =
        issueId ?? issues.find(({ identifier }) => identifier === task)?.id;
      if (id) queued.set(id, status);
      queued.set(task, status);
    }
  }
  for (const issue of issues) {
    const key = issue.project?.id ?? null;
    const group = groups.get(key) ?? {
      name: issue.project?.name ?? "Without a project",
      issues: [],
    };
    group.issues.push(issue);
    groups.set(key, group);
  }

  const query = find.toLowerCase();
  const exact = list?.exactIssueId;
  const numberUnavailable =
    list?.numberLookupUnavailable || (!list && !!taskIdentifierPrefix(query));
  const matchesIssue = ({ id, identifier, title }: TaskListIssue) => {
    if (exact !== undefined) return id === exact;
    if (numberUnavailable) return identifier.toLowerCase() === query;
    if (list?.searchIds) return list.searchIds.has(id);
    return `${identifier} ${title}`.toLowerCase().includes(query);
  };
  const trees = [...groups]
    .toSorted(([a, first], [b, second]) =>
      a === null ? 1 : b === null ? -1 : first.name.localeCompare(second.name),
    )
    .map(([key, group]) => ({ ...group, key, tree: treeOf(group.issues) }));
  const branchesFor = ({ tree, name }: (typeof trees)[number], value: Filter) =>
    matching(
      tree,
      value,
      matchesIssue,
      exact === undefined &&
        !numberUnavailable &&
        !list?.searchIds &&
        name.toLowerCase().includes(query),
    );
  const shown = trees.flatMap((group) => {
    const branches = branchesFor(group, filter);
    const keepPlan = group.plan && filter === "open" && !query;
    return branches.length || keepPlan
      ? [{ ...group, branches, progress: sumProgress(group.tree) }]
      : [];
  });
  const shownCount = shown.reduce(
    (sum, { branches }) => sum + matchingCount(branches),
    0,
  );
  const countOf = (value: Filter) =>
    value === filter
      ? shownCount
      : trees.reduce(
          (sum, group) => sum + matchingCount(branchesFor(group, value)),
          0,
        );
  const next = list?.next;
  const laterPage = Object.values(after).some(Boolean);
  const partial =
    !list || !!(list.incomplete || next?.open || next?.closed || laterPage);
  const countsArePartial = partial || !!next?.search || numberUnavailable;
  const pages = [
    ...(filter !== "done" && next?.open
      ? [{ kind: "open", token: next.open, label: "Older open tasks" } as const]
      : []),
    ...(filter !== "open" && next?.closed
      ? [
          {
            kind: "closed",
            token: next.closed,
            label: "Older closed tasks",
          } as const,
        ]
      : []),
    ...(next?.search
      ? [
          {
            kind: "search",
            token: next.search,
            label: "More search results",
          } as const,
        ]
      : []),
  ];
  return (
    <>
      <div className={controls.tools}>
        <nav aria-label="Which tasks" className={controls.segments}>
          {Object.entries(filters).map(([key, label]) => (
            <TaskTab
              key={key}
              href={tasksAddress(key as Filter, find, false, after)}
              current={key === filter}
              count={countOf(key as Filter)}
              countLabel={countsArePartial ? "shown" : undefined}
            >
              {label}
            </TaskTab>
          ))}
        </nav>
        <search>
          <form className={controls.search} action="/tasks">
            <input type="hidden" name="show" value={filter} />
            <label className="ls-sr" htmlFor="task-search">
              Find a task
            </label>
            <TextField
              key={find}
              id="task-search"
              type="search"
              placeholder="Find a task"
              name="find"
              defaultValue={find}
              maxLength={MAX_TASK_SEARCH}
              suffix={
                <>
                  {find && (
                    <Button
                      href={tasksAddress(filter, "")}
                      size="sm"
                      variant="ghost"
                      icon="x"
                      aria-label="Clear task search"
                    />
                  )}
                  <Button
                    size="sm"
                    type="submit"
                    variant="ghost"
                    icon="search"
                    aria-label="Find"
                  />
                </>
              }
            />
          </form>
        </search>
        {countsArePartial && (
          <p className={controls.countsNote}>Counts show loaded tasks</p>
        )}
      </div>
      {searchShortened && (
        <InlineAlert tone="warning">
          Search uses the first {MAX_TASK_SEARCH} characters.
        </InlineAlert>
      )}
      {cursorInvalid && (
        <InlineAlert tone="warning">
          This page link was invalid. Showing the first page.
        </InlineAlert>
      )}
      {(pages.length > 0 || laterPage) && (
        <nav aria-label="Task pages" className={styles.pages}>
          {laterPage && (
            <Button size="sm" href={tasksAddress(filter, find)}>
              First page
            </Button>
          )}
          {pages.map(({ kind, token, label }) => (
            <Button
              key={kind}
              size="sm"
              href={tasksAddress(filter, find, false, {
                ...after,
                [kind]: token,
              })}
            >
              {label}
            </Button>
          ))}
        </nav>
      )}
      {list?.incomplete && (
        <InlineAlert tone="warning">
          Linear returned only part of the list. Some tasks, their parents or
          their labels may be missing.
        </InlineAlert>
      )}
      {numberUnavailable && (
        <InlineAlert tone="warning" title="Issue number lookup unavailable">
          Showing exact matches from the tasks already loaded.
        </InlineAlert>
      )}
      {shown.length ? (
        <TaskHeaders>
          {shown.map(({ name, plan, key, branches, progress }) => (
            <Card key={key ?? "unprojected"} flush className={styles.project}>
              <details open={Boolean(query)}>
                <summary className={styles.projectHeader} data-project-header>
                  <span className={styles.caret}>
                    <Icon name="chevron-right" size={14} />
                  </span>
                  <span className={styles.content}>
                    <span className={styles.title} title={name}>
                      <Name text={name} isWhole />
                    </span>
                    <span className={styles.meta}>
                      {key !== null && <TypeChip kind="Project" />}
                      <span className={styles.progress}>
                        {key !== null && !partial && <Ring {...progress} />}
                        {progressText(progress, partial)}
                      </span>
                      {plan?.isRepoOff && filter === "open" && !find && (
                        <Badge tone="warning">Repo off</Badge>
                      )}
                    </span>
                  </span>
                </summary>
                <Branches
                  listAddress={tasksAddress(filter, find, false, after)}
                  branches={branches}
                  queued={queued}
                  models={models}
                  depth={1}
                  partial={partial}
                />
                {plan && filter === "open" && !find && planNotice(plan)}
              </details>
            </Card>
          ))}
        </TaskHeaders>
      ) : (
        <EmptyState
          icon="checklist"
          title={
            numberUnavailable || (find && (partial || next?.search))
              ? "No matching tasks on this page"
              : find
                ? "No matching tasks"
                : "No tasks here"
          }
        >
          {numberUnavailable
            ? "Try again to search all of Linear."
            : pages.length > 0
              ? "Look on another page for more tasks."
              : find
                ? "Try a task number or different words."
                : "Switch lists to see other tasks."}
        </EmptyState>
      )}
    </>
  );
}

export function tasksAddress(
  filter: Filter,
  find: string,
  now = false,
  after: TaskListCursors = {},
): string {
  const query = new URLSearchParams();
  if (filter !== "open") query.set("show", filter);
  if (find) query.set("find", find);
  if (now) query.set("view", "now");
  for (const [kind, key] of Object.entries(cursorKeys)) {
    const cursor = after[kind as keyof TaskListCursors];
    if (cursor) query.set(key, cursor);
  }
  return query.size ? `/tasks?${query}` : "/tasks";
}

const cursorKeys = {
  open: "openAfter",
  closed: "closedAfter",
  search: "searchAfter",
} as const;

export const MAX_TASK_SEARCH = 120;
const MAX_CURSOR = 2048;

export const shortcutsOf = (
  params: Record<string, string | string[] | undefined>,
) => {
  const original = typeof params.find === "string" ? params.find.trim() : "";
  const cursorInvalid = Object.values(cursorKeys).some((key) => {
    const value = params[key];
    return (
      value !== undefined &&
      (typeof value !== "string" || !value || value.length > MAX_CURSOR)
    );
  });
  return {
    find: original.slice(0, MAX_TASK_SEARCH),
    searchShortened: original.length > MAX_TASK_SEARCH,
    cursorInvalid,
    after: cursorInvalid ? {} : taskCursors(params),
  };
};

export function taskCursors(
  params: Record<string, string | string[] | undefined>,
): TaskListCursors {
  const after: TaskListCursors = {};
  for (const kind of Object.keys(cursorKeys) as Array<keyof TaskListCursors>) {
    const cursor = params[cursorKeys[kind]];
    if (
      typeof cursor === "string" &&
      cursor.length > 0 &&
      cursor.length <= MAX_CURSOR
    ) {
      after[kind] = cursor;
    }
  }
  return after;
}
