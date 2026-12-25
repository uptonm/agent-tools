import {
  Button,
  EmptyState,
  GroupedList,
  type GroupedListProps,
  Icon,
  InlineAlert,
  ListRow,
  StatusIcon,
  StatusIndicator,
} from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { Page } from "../../../design/page";
import { ago, dayOf } from "../../../server/time";
import type {
  EpicLine,
  Overview,
  Ready,
  TaskLine,
  Work,
  Working,
} from "../../../work/overview";
import type { Stuck } from "../../../work/stuck";
import { Name, UntrustedLine } from "../../untrusted";
import { linkToLinear } from "../approvals/decisions/failed-twice";
import styles from "./page.module.css";

/** What the page knows besides the work itself. */
export interface Around {
  /** How many things wait for the owner in Approvals, of every kind. */
  readonly waiting: number;
  /** What each agent and each machine calls itself, by its ID. */
  readonly names: ReadonlyMap<string, string>;
  /** Where the owner is, for what "today" means. */
  readonly timeZone: string;
  readonly now: Date;
}

const APPROVALS = "/approvals";

const count = (number: number, one: string, many = `${one}s`) =>
  `${number} ${number === 1 ? one : many}`;

/** Linear's own page for it. A row leads nowhere else. */
const hrefOf = ({ url }: Pick<TaskLine, "url">) => linkToLinear(url);

const warning = <Icon name="alert" size={16} color="var(--warning)" />;

/** Who holds a task. A machine's name is the owner's own, and still only a name. */
function holderOf({ by }: Working, { names }: Around): ReactNode {
  const id = "agentId" in by ? by.agentId : by.machineId;
  const name = names.get(id);
  if (name === undefined) return "agentId" in by ? "An agent" : "A machine";
  return "agentId" in by ? (
    <Name text={name} />
  ) : (
    <>
      The machine <Name text={name} />
    </>
  );
}

/** A task that somebody holds, with what they last said about it. */
function WorkingRow({ working, around }: { working: Working; around: Around }) {
  const { line, since, lastHeard, where } = working;
  return (
    <ListRow
      href={line && hrefOf(line)}
      lead={<StatusIcon status="progress" label="Somebody works on it" />}
      id={line?.task}
      title={line ? <Name text={line.title} /> : "A task in Linear"}
      subtitle={
        <>
          {holderOf(working, around)}, since {ago(since).toLowerCase()}
          {where !== undefined && (
            <>
              . Said {ago(lastHeard).toLowerCase()}:{" "}
              <UntrustedLine text={where} />
            </>
          )}
        </>
      }
    />
  );
}

/** Why a task can't move on its own. */
function reasonOf(stuck: Stuck): ReactNode {
  const needs = "needs" in stuck && stuck.needs;
  const itNeeds = needs ? ` It needs ${needs}.` : "";
  if (stuck.why === "circle") {
    const [first, ...more] = stuck.others;
    if (first === undefined) return "It waits for itself.";
    return more.length === 0
      ? `Waits for ${first}, which waits for this.`
      : `Waits in a circle with ${[first, ...more].join(" and ")}.`;
  }
  if (stuck.why === "no agent") return `No agent may take it.${itNeeds}`;
  const agent =
    stuck.agent === undefined ? "an agent" : <Name text={stuck.agent} />;
  const problem = {
    disconnected: "which is disconnected.",
    "no tasks": "which may not take tasks.",
    needs: `which may not do what it needs.${itNeeds}`,
  }[stuck.problem];
  return (
    <>
      Only for {agent}, {problem}
    </>
  );
}

/** How a ready task will move. */
function noteOf(ready: Ready, takers: number): ReactNode {
  if ("waitsFor" in ready) return `Waits for ${ready.waitsFor.join(" and ")}`;
  if ("forAgent" in ready) {
    return (
      <>
        For <Name text={ready.forAgent} />
      </>
    );
  }
  // While no agent may take tasks, the page says so once, at the top.
  if (takers === 0) return "Ready";
  return `${count(ready.takers, "agent")} can take it`;
}

const TONES = {
  "Waits for you": "accent",
  "Can't move": "warning",
  Moving: "success",
  "Nothing ready": "neutral",
  Done: "success",
} as const;

function EpicRow({ epic }: { epic: EpicLine }) {
  const { name, url, done, all, working, word } = epic;
  const share = all === 0 ? 0 : Math.round((100 * done) / all);
  return (
    <ListRow
      href={linkToLinear(url)}
      lead={<Icon name="layers" size={16} color="var(--text-muted)" />}
      title={<Name text={name} />}
      subtitle={
        <>
          <span
            className={`${styles.bar} ${word === "Done" ? styles.done : ""}`}
            aria-hidden
          >
            <i style={{ width: `${share}%` }} />
          </span>
          {done} of {all} done
          {working > 0 && `, ${working} working`}
        </>
      }
      trail={
        <StatusIndicator tone={TONES[word]} hollow={word === "Nothing ready"}>
          {word}
        </StatusIndicator>
      }
    />
  );
}

/** The first line: whether anything needs the owner. */
function FirstLine({ work, around }: { work: Work; around: Around }) {
  const { timeZone, now } = around;
  // A task that was tried twice waits for the owner, also if its question
  // couldn't be put into Approvals just now.
  const waiting = Math.max(around.waiting, work.waitForYou.length);
  const stuck = work.cantMove.length;
  const today = dayOf(now, timeZone);
  const done = work.doneAt.filter((at) => dayOf(at, timeZone) === today);
  const counts = `${work.working.length} working, ${work.ready.length} ready, ${done.length} done today`;
  const things = `${count(waiting, "thing waits", "things wait")} for you`;
  const [tone, icon, title, below] =
    stuck > 0
      ? ([
          "warning",
          "alert",
          stuck === 1
            ? "1 task can't move on its own"
            : `${stuck} tasks can't move on their own`,
          waiting > 0 ? `And ${things} in Approvals` : counts,
        ] as const)
      : waiting > 0
        ? (["accent", "user", things, counts] as const)
        : (["success", "check", "Nothing waits for you", counts] as const);
  return (
    <section className={styles.first} aria-label="Does anything need you">
      <span className={`${styles.mark} ${styles[tone]}`}>
        <Icon name={icon} size={16} />
      </span>
      <div className={styles.words}>
        <h2>{title}</h2>
        <p>{below}</p>
      </div>
      {waiting > 0 && (
        <Button href={APPROVALS} variant={stuck > 0 ? undefined : "primary"}>
          Open Approvals
        </Button>
      )}
    </section>
  );
}

/** What a holder's row has when Linear can't say what the task is. */
const held = (working: readonly Working[], around: Around) =>
  working.map((each) => (
    <WorkingRow
      key={`${each.since.getTime()} ${each.line?.task}`}
      working={each}
      around={around}
    />
  ));

function WorkView({ work, around }: { work: Work; around: Around }) {
  const { takers, waitForYou, cantMove, epics, working, ready } = work;
  const groups: GroupedListProps["groups"] = [];
  const add = (title: string, rows: ReactNode[]) => {
    if (rows.length > 0)
      groups.push({ title, count: rows.length, children: rows });
  };
  add(
    "Wait for you",
    waitForYou.map((line) => (
      <ListRow
        key={line.task}
        href={APPROVALS}
        lead={<Icon name="user" size={16} color="var(--accent)" />}
        id={line.task}
        title={<Name text={line.title} />}
        subtitle="It was tried twice. Say in Approvals what happens with it."
      />
    )),
  );
  add(
    "Can't move",
    cantMove.map((line) => (
      <ListRow
        key={line.task}
        href={hrefOf(line)}
        lead={warning}
        id={line.task}
        title={<Name text={line.title} />}
        subtitle={reasonOf(line.stuck)}
      />
    )),
  );
  add(
    "Epics",
    epics.map((epic) => <EpicRow key={epic.url} epic={epic} />),
  );
  add("Working", held(working, around));
  add(
    "Ready",
    ready.map((line) => (
      <ListRow
        key={line.task}
        href={hrefOf(line)}
        lead={<StatusIcon status="todo" label="Ready" />}
        id={line.task}
        title={<Name text={line.title} />}
        subtitle={noteOf(line, takers)}
      />
    )),
  );
  return (
    <>
      {takers === 0 && (
        <div className={styles.alert}>
          <InlineAlert
            tone="info"
            title="No agent may take tasks yet"
            actions={<Button href="/agents">Go to Agents</Button>}
          >
            Turn on Tasks for an agent on its page. Until then, what's ready
            waits here.
          </InlineAlert>
        </div>
      )}
      <FirstLine work={work} around={around} />
      {groups.length === 0 ? (
        <EmptyState icon="checklist" title="No work yet">
          What's ready in your Linear shows up here: issues that aren't started
          and have no person on them.
        </EmptyState>
      ) : (
        <div className={styles.rows}>
          <GroupedList groups={groups} />
        </div>
      )}
      {work.hasMore && (
        <p className={`ls-help ${styles.note}`}>
          Linear has more than this page shows.
        </p>
      )}
    </>
  );
}

/** What the page says for each way that Linear can be missing. Only the second one is a surprise. */
const WITHOUT = {
  "not connected": {
    tone: "info",
    title: "Linear isn't connected",
    text: "Tasks are issues in your Linear, so there's nothing to show yet. Nobody can take, finish or add a task until it's connected.",
    button: "Connect Linear",
  },
  "signed out": {
    tone: "danger",
    title: "Linear signed you out",
    text: "The work is kept there, so this page can't show it. Agents keep what they hold. Nobody can take, finish or add a task until you connect it again.",
    button: "Connect again",
  },
  "not reachable": {
    tone: "warning",
    title: "Linear can't be reached now",
    text: "The work is kept there, so this page can't show it. Agents keep what they hold. Open this page again in a moment.",
    button: undefined,
  },
} as const;

/** Without Linear, only who holds what is known. */
function WithoutLinear({
  overview,
  around,
}: {
  overview: Exclude<Overview, { linear: "there" }>;
  around: Around;
}) {
  const { tone, title, text, button } = WITHOUT[overview.linear];
  const rows = held(overview.working, around);
  return (
    <>
      <div className={styles.alert}>
        <InlineAlert
          tone={tone}
          title={title}
          actions={
            button && (
              <Button href="/connectors/linear" variant="primary">
                {button}
              </Button>
            )
          }
        >
          {text}
        </InlineAlert>
      </div>
      {rows.length > 0 && (
        <div className={styles.rows}>
          <GroupedList
            groups={[{ title: "Held now", count: rows.length, children: rows }]}
          />
        </div>
      )}
    </>
  );
}

/** The whole of the work, below the page's header. */
export function TasksView({
  overview,
  around,
}: {
  overview: Overview;
  around: Around;
}) {
  return (
    <Page>
      {overview.linear === "there" ? (
        <WorkView work={overview.work} around={around} />
      ) : (
        <WithoutLinear overview={overview} around={around} />
      )}
    </Page>
  );
}
