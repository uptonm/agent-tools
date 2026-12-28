import {
  Badge,
  Button,
  EmptyState,
  Icon,
  InlineAlert,
  PriorityIcon,
  StatusIcon,
  TextLink,
  Tooltip,
} from "@agent-tools/design-kit";
import type {
  TaskListCursors,
  TaskListIssue,
  TaskListResult,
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
import { TaskSessionLink } from "../../task-session-link";
import { Name } from "../../untrusted";
import { linkToLinear } from "./linear-link";
import { taskAddress } from "./task-address";
import {
  conditionsOf,
  MAX_TASK_SEARCH,
  matchesConditions,
} from "./task-filters";
import { TaskHeaders } from "./task-headers";
import styles from "./task-list.module.css";
import { TaskSearch } from "./task-search";
import {
  type Branch,
  type Filter,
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
  paused: "Paused for you",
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
  paused: "todo",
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
      | "queueOrder"
      | "waitingForMachine"
      | "cordonedMachines"
      | "labels"
      | "waitingForModel"
      | "builder"
      | "reviewer"
    >
  > & { sessionHref?: string | null };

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

export const routingReasons = {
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

/** The outer name describes the task, not the kit icon's priority scale. */
function Mark({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className={styles.mark} role="img" aria-label={label}>
      <Tooltip label={label}>
        <span aria-hidden="true">{children}</span>
      </Tooltip>
    </span>
  );
}

function TaskMarks({
  labels,
  issue,
}: {
  labels: RowStatus["labels"];
  issue: ListedIssue;
}) {
  const difficulty = labels?.difficulty ?? difficultyOf(issue.labels);
  const sensitive = labels
    ? labels.risk === "Sensitive"
    : issue.labels.some(
        ({ name, parent }) => name === "Sensitive" && parent === null,
      );
  if (!difficulty && !sensitive)
    return issue.detailsUnavailable || issue.labelsUnavailable ? (
      <Mark label="Labels unavailable">
        <Icon name="help" size={14} />
      </Mark>
    ) : null;
  const level = difficulty ?? "Standard";
  return (
    <span className={styles.labels}>
      <Mark label={`${level} difficulty`}>
        <PriorityIcon
          level={level === "Light" ? 4 : level === "Hard" ? 2 : 3}
          size={14}
        />
      </Mark>
      <Mark label={sensitive ? "Sensitive" : "Routine"}>
        <Icon
          name={sensitive ? "alert" : "shield"}
          size={14}
          color={sensitive ? "var(--warning-text)" : "currentColor"}
        />
      </Mark>
      {labels?.raisedByScan && (
        <Mark label="Raised by scan">
          <Icon name="search" size={14} color="var(--warning-text)" />
        </Mark>
      )}
      {labels && labels.builderPool !== level && (
        <Mark label={`Builds as ${labels.builderPool}`}>
          <Icon name="arrow-up" size={14} />
        </Mark>
      )}
    </span>
  );
}

function ModelChoices({
  builder,
  reviewer,
  models,
}: RowStatus & { models: ReadonlyMap<string, TaskModelInfo> }) {
  if (!builder && !reviewer) return null;
  return (
    <span className={styles.assignments}>
      {(
        [
          ["builder", builder],
          ["reviewer", reviewer],
        ] as const
      ).map(([role, choice]) => {
        if (!choice) return null;
        const offered = models.get(choice.model);
        const provider = taskModelProvider(choice.model, offered);
        const name = taskModelName(choice.model, offered?.name);
        return (
          <Mark
            key={role}
            label={`${choice.pool} ${role} · ${provider.name} · ${name} · ${routingReasons[choice.reason]}`}
          >
            <ProviderMark provider={provider} />
          </Mark>
        );
      })}
    </span>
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
  return (
    <span className={styles.content}>
      <span className={styles.title} data-task-title>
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
              {line?.queueOrder !== undefined && (
                <span>#{line.queueOrder + 1} · </span>
              )}
              {line?.waitingForMachine ? "Waiting for a machine" : standing}
              {state === "cordoned" && (
                <>
                  . <CordonedDestinations machines={line?.cordonedMachines} />
                </>
              )}
            </span>
          </span>
        )}
        {kind !== "Epic" && <TaskMarks issue={issue} labels={line?.labels} />}
        {kind !== "Epic" &&
          (line?.sessionHref !== undefined || issue.state === "started") && (
            <TaskSessionLink href={line?.sessionHref ?? null} />
          )}
        {state === "asks" && (
          <Button
            href="/approvals"
            size="sm"
            variant="ghost"
            aria-label={`Answer for ${issue.identifier}`}
          >
            Answer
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
              <div className={styles.row}>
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
  extra = "",
  searchShortened,
  cursorInvalid,
  notices,
  committed,
  onPreview,
  onToggle,
  expanded,
  localOnly,
}: {
  list?: TaskListResult;
  plans: readonly PlanLine[];
  runs: readonly (Pick<RunLine, "task" | "state" | "issueId"> & {
    sessionHref?: string | null;
  })[];
  models: ReadonlyMap<string, TaskModelInfo>;
  filter: Filter;
  find: string;
  after: TaskListCursors;
  extra?: string;
  searchShortened?: boolean;
  cursorInvalid?: boolean;
  notices: ReadonlyMap<string, ReactNode>;
  committed: string;
  onPreview: (query?: string) => void;
  onToggle: (key: string, open: boolean) => void;
  expanded: ReadonlyMap<string, boolean>;
  localOnly?: boolean;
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
  // Runs arrive oldest first. A newer run with a session takes precedence.
  for (const { issueId, state, sessionHref } of runs) {
    if (!issueId) continue;
    const line = queued.get(issueId);
    queued.set(issueId, {
      ...(line ?? { is: state, after: [] }),
      sessionHref: sessionHref ?? line?.sessionHref ?? null,
    });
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

  const address = (cursors: TaskListCursors = {}) =>
    tasksAddress(filter, find, false, cursors, extra);
  const search = address(after).split("?")[1] ?? "";
  const conditions = conditionsOf(new URLSearchParams(search)).filter(
    (chip) =>
      chip.field !== "find" && (chip.field !== "status" || chip.exclude),
  );
  const query = find.toLowerCase();
  const narrowed = !!query || conditions.length > 0;
  const exact = list?.exactIssueId;
  const numbered = /^[a-z][a-z0-9]*-\d+$/i.test(query);
  const numberUnavailable =
    list?.numberLookupUnavailable || (!list && numbered);
  const matchesIssue = ({ id, identifier, title, project }: TaskListIssue) => {
    if (exact !== undefined) return id === exact;
    if (numberUnavailable || (localOnly && numbered))
      return identifier.toLowerCase() === query;
    if (list?.searchIds) return list.searchIds.has(id);
    return (
      `${identifier} ${title}`.toLowerCase().includes(query) ||
      (project?.name ?? "Without a project").toLowerCase().includes(query)
    );
  };
  const trees = [...groups]
    .toSorted(([a, first], [b, second]) =>
      a === null ? 1 : b === null ? -1 : first.name.localeCompare(second.name),
    )
    .map(([key, group]) => ({ ...group, key, tree: treeOf(group.issues) }));
  const filtering =
    narrowed || filter !== "open" || new URLSearchParams(search).has("show");
  const shown = trees.flatMap((group) => {
    const branches = matching(
      group.tree,
      filter,
      (issue) => matchesIssue(issue) && matchesConditions(issue, conditions),
      false,
    );
    // Count matching descendants before applying the disclosure state.
    const count = matchingCount(branches);
    return count
      ? [{ ...group, count, branches, progress: sumProgress(group.tree) }]
      : [];
  });
  const shownCount = shown.reduce((sum, group) => sum + group.count, 0);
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
      <TaskSearch
        query={committed}
        onPreview={onPreview}
        count={shownCount}
        partial={countsArePartial}
        tags={[
          ...new Set(
            issues.flatMap((issue) => issue.labels.map((label) => label.name)),
          ),
        ].sort()}
      />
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
            <Button size="sm" href={address()}>
              First page
            </Button>
          )}
          {pages.map(({ kind, token, label }) => (
            <Button
              key={kind}
              size="sm"
              href={address({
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
            <div
              key={key ?? "unprojected"}
              className={styles.project}
              data-ungrouped={key === null}
            >
              <details
                open={expanded.get(`${narrowed}:${key}`) ?? narrowed}
                onToggle={(event) =>
                  onToggle(`${narrowed}:${key}`, event.currentTarget.open)
                }
              >
                <summary className={styles.projectHeader} data-project-header>
                  <span className={styles.caret}>
                    <Icon name="chevron-right" size={14} />
                  </span>
                  <span className={styles.content}>
                    <span className={styles.title}>
                      <Name text={name} isWhole />
                    </span>
                    <span className={styles.meta}>
                      {key !== null && <TypeChip kind="Project" />}
                      <span className={styles.progress}>
                        {key !== null && !partial && <Ring {...progress} />}
                        {progressText(progress, partial)}
                      </span>
                      {plan?.isRepoOff && filter === "open" && !narrowed && (
                        <Badge tone="warning">Repo off</Badge>
                      )}
                    </span>
                  </span>
                </summary>
                <Branches
                  listAddress={address(after)}
                  branches={branches}
                  queued={queued}
                  models={models}
                  depth={1}
                  partial={partial}
                />
                {plan && filter === "open" && !narrowed && notices.get(plan.id)}
              </details>
            </div>
          ))}
        </TaskHeaders>
      ) : (
        <EmptyState
          icon="checklist"
          title={
            numberUnavailable || (filtering && (partial || next?.search))
              ? "No matching tasks on this page"
              : filtering
                ? "No matching tasks"
                : "No tasks here"
          }
        >
          {numberUnavailable
            ? "Try again to search all of Linear."
            : pages.length > 0
              ? "Look on another page for more tasks."
              : filtering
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
  extra = "",
): string {
  const query = new URLSearchParams(extra);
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
