import {
  Button,
  EmptyState,
  GroupedList,
  type GroupedListProps,
  Icon,
  InlineAlert,
  ListRow,
  StatusIcon,
} from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { SelectField, TextField } from "../../../design/field";
import { Page } from "../../../design/page";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import { effortOf } from "../../../queue/effort";
import type {
  Overview,
  PlanLine,
  RunLine,
  Standing,
  TaskLine,
} from "../../../queue/overview";
import { ago } from "../../../server/time";
import { Address, Name } from "../../untrusted";
import { linkToLinear } from "./linear-link";
import styles from "./page.module.css";

type Press = (form: FormData) => Promise<void>;
type WorkerModel = NonNullable<Overview["models"]>[number];

/** What the buttons do. Only the page has them, with the owner's own sign-in. */
export interface Presses {
  readonly lookAtPlan: Press;
  readonly stop: Press;
  readonly setWorkers: Press;
  readonly pickProject: Press;
  readonly unpickProject: Press;
  readonly addModel: Press;
  readonly setEffort: Press;
  readonly removeModel: Press;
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

function TaskRow({ line }: { line: TaskLine }) {
  const { task, title, url, is, after } = line;
  return (
    <ListRow
      href={linkToLinear(url)}
      lead={ICONS[is]}
      id={task}
      title={<Name text={title} />}
      subtitle={
        is === "blocked" ? `${STANDS[is]} ${after.join(" and ")}` : STANDS[is]
      }
    />
  );
}

/**
 * A run that has a worker, or waits for the owner. Stop ends it, and its task
 * waits for a new yes. Not after its merge: that's on the main branch, and
 * the queue watches it to its end.
 */
function RunRow({ run, press }: { run: RunLine; press: Presses | undefined }) {
  const { id, task, state, isReader, model, since } = run;
  return (
    <ListRow
      href={
        state === "asks" || state === "your merge" ? "/approvals" : undefined
      }
      lead={ICONS[state]}
      id={task}
      title={isReader ? `Second reader. ${STANDS[state]}` : STANDS[state]}
      subtitle={
        <>
          On <Name text={model} />, since {ago(since).toLowerCase()}
        </>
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
  const { settings, isPaused, plans = [], runs } = overview;
  const tasks = plans.flatMap(({ tasks }) => tasks);
  const of = (is: Standing) => tasks.filter((task) => task.is === is).length;
  const working = runs.filter(
    ({ state }) => state === "starts" || state === "works",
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
          {working} of {count(settings.workers, "worker")} busy,{" "}
          {of("in line") + of("blocked")} in line,{" "}
          {of("read") + of("merging") + of("merged")} waiting for a merge
        </p>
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
  const { id, name, tasks } = plan;
  const waiting = tasks.filter(({ is }) => is === "no yes").length;
  return {
    title: name,
    count: tasks.length,
    children: (
      <>
        {tasks.map((line) => (
          <TaskRow key={line.task} line={line} />
        ))}
        {tasks.length === 0 && (
          <p className={`ls-help ${styles.note}`}>It has no open tasks.</p>
        )}
        {waiting > 0 && press && (
          <form action={press.lookAtPlan} className={styles.start}>
            <input type="hidden" name="plan" value={id} />
            <SubmitButton variant="primary" working="Opening">
              Look at {count(waiting, "task")} and start
            </SubmitButton>
          </form>
        )}
      </>
    ),
  };
}

/** With its provider, because two of them can have a model with the same name. */
const modelName = ({ name, provider }: WorkerModel) => `${name} (${provider})`;

/** What T3 Code's own pages call them. */
const effortName = (effort: string) =>
  effort === "xhigh"
    ? "Extra high"
    : effort.charAt(0).toUpperCase() + effort.slice(1);

/** One model of the order, with how hard it thinks. While nobody can say what it offers, it's only its ID. */
function ModelRow({
  id,
  number,
  model,
  effort,
  press,
}: {
  id: string;
  number: number;
  model: WorkerModel | undefined;
  effort: string;
  press: Presses;
}) {
  const { efforts = [] } = model ?? {};
  const options = efforts.map((value) => ({ value, label: effortName(value) }));
  // Then it starts with its own default, and the list shows that instead of the first one.
  if (!efforts.includes(effort)) {
    options.unshift({ value: "", label: "Its own default" });
  }
  return (
    <div className={`${styles.one} ${styles.model}`}>
      <span>
        {number}. <Name text={model ? modelName(model) : id} />
      </span>
      <div className={styles.presses}>
        {efforts.length > 0 && (
          <form action={press.setEffort} className={styles.effort}>
            <input type="hidden" name="model" value={id} />
            <SelectField
              label="Effort"
              name="effort"
              defaultValue={efforts.includes(effort) ? effort : ""}
              options={options}
            />
            <SubmitButton size="sm" working="Saving">
              Save
            </SubmitButton>
          </form>
        )}
        <form action={press.removeModel}>
          <input type="hidden" name="model" value={id} />
          <SubmitButton size="sm" working="Removing">
            Remove
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}

/** What the owner sets: how many workers, on which models in which order, and which projects with which repo. */
function Settings({ overview, press }: { overview: Overview; press: Presses }) {
  const { settings, models, projects } = overview;
  const moreModels = (models ?? []).filter(
    ({ id }) => !settings.models.includes(id),
  );
  const moreProjects = (projects ?? []).filter(
    ({ id }) => !settings.projects.some((picked) => picked.id === id),
  );
  return (
    <TitledCard title="Queue">
      <div className={styles.settings}>
        <form action={press.setWorkers} className={styles.set}>
          <SelectField
            label="Workers at once"
            name="workers"
            defaultValue={String(settings.workers)}
            options={[1, 2, 3, 4, 5, 6, 7, 8].map((number) => ({
              value: String(number),
              label: String(number),
            }))}
          />
          <SubmitButton working="Saving">Save</SubmitButton>
        </form>
        <section aria-label="Models">
          <h3>Models, in the order in which they're tried</h3>
          {settings.models.map((id, index) => (
            <ModelRow
              key={id}
              id={id}
              number={index + 1}
              model={models?.find((model) => model.id === id)}
              effort={effortOf(settings, id)}
              press={press}
            />
          ))}
          {settings.models.length === 0 && (
            <p className="ls-help">None yet. Nothing starts without one.</p>
          )}
          {models === undefined && (
            <p className="ls-help">
              T3 Code can't be asked for its models right now.
            </p>
          )}
          {moreModels.length > 0 && (
            <form action={press.addModel} className={styles.set}>
              <SelectField
                label="Add a model"
                name="model"
                options={moreModels.map((model) => ({
                  value: model.id,
                  label: modelName(model),
                }))}
              />
              <SubmitButton working="Adding">Add</SubmitButton>
            </form>
          )}
        </section>
        <section aria-label="Projects">
          <h3>Projects in Linear that the queue works on</h3>
          {settings.projects.map(({ id, name, repo }) => (
            <form key={id} action={press.unpickProject} className={styles.one}>
              <input type="hidden" name="project" value={id} />
              <span>
                <Name text={name} />, in <Address text={repo} />
              </span>
              <SubmitButton size="sm" working="Removing">
                Remove
              </SubmitButton>
            </form>
          ))}
          {projects === undefined && (
            <p className="ls-help">
              Linear can't be read right now. Connect it on the Connectors page.
            </p>
          )}
          {moreProjects.length > 0 && (
            <form action={press.pickProject} className={styles.set}>
              <SelectField
                label="Add a project"
                name="project"
                options={moreProjects.map(({ id, name }) => ({
                  value: id,
                  label: name,
                }))}
              />
              <TextField
                label="Its repo"
                help="As owner/name. Its workers start there."
                name="repo"
                required
              />
              <SubmitButton working="Adding">Add</SubmitButton>
            </form>
          )}
        </section>
      </div>
    </TitledCard>
  );
}

/** The whole page below its header. */
export function TasksView({ overview, press, notSaved }: Props) {
  const { settings, plans, runs } = overview;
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
          Add a project below. Its tasks start once you said yes to them.
        </EmptyState>
      )}
      {press && (
        <div className={styles.queue}>
          <Settings overview={overview} press={press} />
        </div>
      )}
    </Page>
  );
}
