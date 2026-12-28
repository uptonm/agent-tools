import {
  Button,
  DescriptionList,
  InlineAlert,
  StatusIcon,
  TextLink,
} from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireOwner } from "../../../../auth/clerk";
import { titleShown } from "../../../../calls/run-tool";
import { listCalls } from "../../../../db/activity";
import { agentIdentities } from "../../../../db/agent-profiles";
import { type TaskSession, taskSessions } from "../../../../db/task-sessions";
import { SidePanel } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { SubmitButton } from "../../../../design/submit-button";
import { taskModelProvider } from "../../../../design/worker-provider";
import { repoOf } from "../../../../queue/github";
import { labelChips, poolsOf } from "../../../../queue/labels";
import { standOf } from "../../../../queue/overview";
import { ownersMerge } from "../../../../queue/runs";
import { taskDetailOf, taskRunModels } from "../../../../queue/task-detail";
import { MOST_TEXT } from "../../../../queue/text";
import { ago } from "../../../../server/time";
import { AgentPortrait } from "../../../agent-place";
import { TaskLabels } from "../../../task-labels";
import { TaskSessionLink } from "../../../task-session-link";
import { Name, UntrustedLine, UntrustedMarkdown } from "../../../untrusted";
import { livePage } from "../../live-page";
import { listAddress, taskAddress } from "../task-address";
import {
  LinearNumber,
  routingReasons,
  statusText,
  TaskModel,
  TypeChip,
} from "../task-list";
import { pressNow, stopFromTask } from "./actions";
import styles from "./page.module.css";
import { taskApprovals } from "./task-approvals";
import { TaskComments } from "./task-comments";
import { TaskText } from "./task-text";

export const metadata = { title: "Task" };

type Detail = NonNullable<Awaited<ReturnType<typeof taskDetailOf>>>;

async function Steps({
  detail,
  userId,
  approvalHref,
}: {
  detail: Detail;
  userId: string;
  approvalHref: string;
}) {
  const { kind, author, reader, routing } = detail;
  const ids = [author, reader].flatMap((run) => (run ? [run.model] : []));
  const [offered, identities] = await Promise.all([
    taskRunModels(userId, ids),
    agentIdentities(userId, [author?.agentId, reader?.agentId]),
  ]);
  const modelName = (run: NonNullable<Detail["author"]>) => {
    const model = offered.find((each) => each.id === run.model);
    const provider = taskModelProvider(run.model, model);
    const choice = run.routing?.choice;
    const agent = identities.get(run.agentId ?? "");
    return (
      <>
        {agent && (
          <>
            <AgentPortrait
              name={agent.name}
              picture={agent.picture}
              origin={agent.returnsTo}
            />{" "}
            <Name text={agent.name} />
          </>
        )}
        <TaskModel model={run.model} offered={model} />
        <span className={styles.routing}>
          <Name text={provider.name} isWhole />
          {choice &&
            ` · ${choice.pool} pool · ${routingReasons[choice.reason]}`}
        </span>
      </>
    );
  };
  const research = kind === "Spike" || kind === "Idea";
  const state = author?.state;
  const { builderPool, reviewerPool } = poolsOf(routing);
  const pull = author?.pullRequest;
  const reviewed =
    !!pull &&
    (state === "merging" ||
      state === "landing" ||
      state === "merged" ||
      state === "reverting" ||
      state === "done");
  const merged = !!pull && (state === "merged" || state === "done");
  const yours =
    !!author && state === "merging" && author.lastWords === ownersMerge(author);
  const steps: {
    name: string;
    who: ReactNode;
    status: "todo" | "done" | "progress" | "canceled";
  }[] = [
    {
      name: research ? "Research" : "Build",
      who: author ? modelName(author) : `The ${builderPool} pool`,
      status:
        state === "failed" || state === "stopped"
          ? "canceled"
          : pull || state === "done"
            ? "done"
            : author
              ? "progress"
              : "todo",
    },
  ];
  if (!research)
    steps.push(
      {
        name: "Review",
        who: reader ? modelName(reader) : `The ${reviewerPool} pool`,
        status: reviewed ? "done" : state === "read" ? "progress" : "todo",
      },
      {
        name: "Checks",
        who:
          state === "merged"
            ? "Main branch checks"
            : merged || yours
              ? "Passed"
              : state === "merging"
                ? "Checks running"
                : "On the pull request",
        status:
          state === "merged" || (state === "merging" && !yours)
            ? "progress"
            : merged || yours
              ? "done"
              : "todo",
      },
      {
        name: "Merge",
        who: merged ? (
          "Merged"
        ) : yours ? (
          <TextLink href={approvalHref}>Needs your merge</TextLink>
        ) : routing.risk === "Sensitive" || author?.addedBy ? (
          "After you've read it"
        ) : (
          "When checks pass"
        ),
        status: merged
          ? "done"
          : yours || state === "landing"
            ? "progress"
            : "todo",
      },
    );
  return (
    <section>
      <h2>{research ? "Research" : "Build, review and checks"}</h2>
      <ol className={styles.steps}>
        {steps.map(({ name, who, status }) => (
          <li key={name}>
            <StatusIcon status={status} size={14} />
            <span>{name}</span>
            <span>{who}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Text({ description }: { description: string }) {
  return (
    <TaskText hasCode={/^\s{0,3}(```|~~~)|^(?: {4}|\t)\S/m.test(description)}>
      <UntrustedMarkdown text={description.slice(0, MOST_TEXT)} />
      {description.length > MOST_TEXT && (
        <p className={styles.help}>
          This text is too long to show in full. Shorten it in Linear before
          starting it.
        </p>
      )}
    </TaskText>
  );
}

async function Related({
  userId,
  detail,
  requests,
}: {
  userId: string;
  detail: Detail;
  requests: Awaited<ReturnType<typeof taskApprovals>>;
}) {
  const { task, author } = detail;
  const calls = author
    ? await listCalls(userId, { issueId: task.id, callsOnly: true, limit: 3 })
    : [];
  const pull = author?.pullRequest;
  return (
    <section>
      <h2>Related approvals</h2>
      {requests.length ? (
        <ul className={styles.related}>
          {requests.map(({ id, title, summary, status, open, createdAt }) => (
            <li key={id} className={styles.record}>
              <TextLink href={`/approvals/${id}`}>{title}</TextLink>
              {summary && <UntrustedLine text={summary} />}
              <span>
                <strong data-open={open}>{open ? "Open" : "Closed"}</strong>
                {status && ` · ${status}`} ·{" "}
                <time
                  dateTime={createdAt.toISOString()}
                  title={createdAt.toUTCString()}
                >
                  {ago(createdAt)} · {createdAt.toISOString().slice(11, 16)} UTC
                </time>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.help}>No approvals linked to this task.</p>
      )}
      <h2 className={styles.more}>Related</h2>
      <ul className={styles.related}>
        <li>
          Linear · <LinearNumber task={task.identifier} url={task.url} />
        </li>
        {pull && repoOf(pull) && (
          <li>
            <TextLink href={pull}>
              Pull request #{pull.split("/").at(-1)}
            </TextLink>
          </li>
        )}
        <li>
          <TextLink
            href={`/specs?${new URLSearchParams({ q: task.identifier })}`}
          >
            Search specs for {task.identifier}
          </TextLink>
        </li>
        {
          await Promise.all(
            calls.map(async ({ id, createdAt, tool }) => (
              <li key={id} className={styles.record}>
                <TextLink href={`/activity/${id}`}>
                  {(await titleShown(tool.split("_")[0] ?? "", tool)) ?? tool}
                </TextLink>
                <span>
                  Activity ·{" "}
                  <time dateTime={createdAt.toISOString()}>
                    {ago(createdAt)}
                  </time>
                </span>
              </li>
            )),
          )
        }
      </ul>
    </section>
  );
}

function History({ detail }: { detail: Detail }) {
  const { task, open, history } = detail;
  const runs = [...history].reverse();
  if (open) runs.push(open);
  return (
    <section>
      <h2>History</h2>
      <ul className={styles.history}>
        {runs.reverse().map((run) => {
          const start = run.endedAt ?? run.createdAt;
          const status = standOf(run);
          return (
            <li key={run.id}>
              <span>
                {status
                  ? statusText[status]
                  : run.state === "done"
                    ? "Finished"
                    : run.state === "failed"
                      ? "Failed"
                      : "Stopped"}
              </span>
              <time dateTime={start.toISOString()}>{ago(start)}</time>
            </li>
          );
        })}
        <li>
          <span>Written in Linear</span>
          <time dateTime={task.createdAt}>{ago(new Date(task.createdAt))}</time>
        </li>
      </ul>
    </section>
  );
}

const sessionTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

const sessionOutcomes: Partial<
  Record<NonNullable<TaskSession["outcome"]>, string>
> = {
  conflict: "Merge conflict",
  done: "Finished",
  failed: "Failed",
  stopped: "Stopped",
};

function SessionTime({ date }: { date: Date | null }) {
  return date ? (
    <time dateTime={date.toISOString()}>{sessionTime.format(date)} UTC</time>
  ) : (
    "Not recorded"
  );
}

function SessionHistory({
  sessions: { history, count },
}: {
  sessions: Awaited<ReturnType<typeof taskSessions>>;
}) {
  if (!count) return null;
  return (
    <section>
      <h2>T3 session history</h2>
      <p>{count === 1 ? "1 session" : `${count} sessions`}</p>
      <ul className={styles.sessions}>
        {history.map((session) => (
          <li key={`${session.runId}/${session.role}`}>
            <DescriptionList
              items={[
                {
                  label: "Role",
                  value:
                    session.role.charAt(0).toUpperCase() +
                    session.role.slice(1),
                },
                { label: "Machine", value: <Name text={session.machine} /> },
                {
                  label: "Model",
                  value: (
                    <Name
                      text={[session.provider, session.model]
                        .filter(Boolean)
                        .join("/")}
                    />
                  ),
                },
                {
                  label: "Started",
                  value: <SessionTime date={session.startedAt} />,
                },
                {
                  label: "Ended",
                  value: session.active ? (
                    "—"
                  ) : (
                    <SessionTime date={session.endedAt} />
                  ),
                },
                {
                  label: "Outcome",
                  value: session.outcome
                    ? (sessionOutcomes[session.outcome] ?? "Ended")
                    : "In progress",
                },
              ]}
            />
            <TaskSessionLink href={session.url} />
          </li>
        ))}
      </ul>
    </section>
  );
}

async function TaskPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (id.length > 200) notFound();
  const detail = await taskDetailOf(userId, id);
  if (!detail) notFound();
  const sessions = await taskSessions(userId, detail.task.id);
  const { task, kind, descendants, open, plan, approved, priority, action } =
    detail;
  const back = listAddress(query.list);
  const project = task.project?.name ?? "Without a project";
  const epicHref = task.parent ? taskAddress(task.parent.id, back) : undefined;
  const asEpic = kind === "Epic";
  const standing = open && standOf(open);
  const requests = await taskApprovals(
    userId,
    task,
    detail.needsPlanApproval,
    open,
  );
  const pause = requests.find((row) => row.paused);
  const decision =
    pause?.id ??
    (open && requests.find((row) => row.open && row.runId === open.id)?.id);
  const approvalHref = decision ? `/approvals/${decision}` : "/approvals";
  const status = asEpic
    ? `${descendants.filter((child) => child.state === "completed").length} of ${descendants.length} done`
    : pause
      ? "Paused for you"
      : standing
        ? statusText[standing]
        : task.state === "completed"
          ? "Done"
          : task.isGone || ["canceled", "duplicate"].includes(task.state)
            ? "Closed"
            : priority
              ? "Next free slot"
              : task.state === "started"
                ? "In progress"
                : task.waitsFor.length
                  ? "Blocked"
                  : approved
                    ? "Approved"
                    : kind === "Task" && task.state === "unstarted"
                      ? "Not approved"
                      : "Backlog";
  const help = pause
    ? "This changes priority. The task still waits for you to release it in Approvals."
    : asEpic
      ? "This approves the exact text and priority of each task shown under Tasks to start. They take the next free slots as they become ready."
      : kind === "Spike" || kind === "Idea"
        ? "This puts research in the next free slot. Findings go on the issue in Linear."
        : approved
          ? "This gives the task priority for the next free slot."
          : "This approves the exact text below and gives the task priority for the next free slot.";
  const labels = labelChips(detail.linearLabels, detail.routing);
  return (
    <>
      <PageHeader
        title={task.identifier}
        parents={[
          { label: "Tasks", icon: "checklist", href: back },
          { label: project, href: back },
          ...(task.parent
            ? [{ label: task.parent.title, href: epicHref }]
            : []),
        ]}
      >
        <Button
          href="/tasks#queue-settings"
          icon="settings"
          size="sm"
          className={styles.settings}
          aria-label="Queue settings"
        >
          <span>Queue settings</span>
        </Button>
      </PageHeader>
      <div className={styles.layout}>
        <article>
          <p className={styles.context}>
            <Name text={project} isWhole />
            {task.parent && (
              <>
                {" "}
                ·{" "}
                <TextLink href={epicHref}>
                  <Name text={task.parent.title} isWhole />
                </TextLink>
              </>
            )}
          </p>
          <h1 className="ls-h1">
            <Name text={task.title} isWhole />
          </h1>
          <div className={styles.facts}>
            <TypeChip kind={kind} />
            <StatusIcon
              size={14}
              status={
                task.state === "completed" ? "done" : open ? "progress" : "todo"
              }
            />
            <LinearNumber task={task.identifier} url={task.url} />
            <span>{status}</span>
            {!asEpic && <TaskLabels labels={labels} />}
          </div>
          {!asEpic &&
            (sessions.current || open || task.state === "started") && (
              <div>
                <TaskSessionLink href={sessions.current?.url ?? null} />
              </div>
            )}
          {query.notSaved !== undefined && (
            <InlineAlert tone="warning">
              {query.notSaved === "stop"
                ? "The task couldn’t be stopped. Try again."
                : "The task couldn’t be started. Read the current text and try again."}
            </InlineAlert>
          )}
          {action && (
            <form action={pressNow} className={styles.action}>
              <input type="hidden" name="id" value={task.id} />
              <input type="hidden" name="list" value={back} />
              <input type="hidden" name="snapshot" value={action.snapshot} />
              <SubmitButton
                size="sm"
                variant="primary"
                working="Starting…"
                aria-describedby="now-help"
              >
                {action.label}
              </SubmitButton>
              <p id="now-help" className={styles.help}>
                {help}
              </p>
            </form>
          )}
          {open &&
            standing &&
            standing !== "merged" &&
            standing !== "handoff" && (
              <form action={stopFromTask} className={styles.action}>
                <input type="hidden" name="id" value={task.id} />
                <input type="hidden" name="list" value={back} />
                <input type="hidden" name="run" value={open.id} />
                <SubmitButton size="sm" working="Stopping…">
                  Stop task
                </SubmitButton>
              </form>
            )}
          {!plan && !task.isGone && task.state !== "completed" && (
            <p className={styles.help}>
              To start this work, first choose its project and repo in Queue
              settings.
            </p>
          )}
          {standing === "asks" && (
            <TextLink href={approvalHref}>Answer in Approvals</TextLink>
          )}
          <Text description={task.description} />
          {asEpic && action && (
            <section className={styles.children}>
              <h2>Tasks to start</h2>
              {action.entries.map(({ issue }) => (
                <section key={issue.id}>
                  <h3>
                    <TextLink href={taskAddress(issue.id, back)}>
                      <Name text={issue.title} isWhole />
                    </TextLink>
                  </h3>
                  <Text description={issue.description} />
                </section>
              ))}
            </section>
          )}
          {asEpic && descendants.length > 0 && (
            <section className={styles.children}>
              <h2>In this epic</h2>
              <ul>
                {descendants.map((issue) => (
                  <li key={issue.id}>
                    <TextLink href={taskAddress(issue.id, back)}>
                      {issue.identifier} <Name text={issue.title} isWhole />
                    </TextLink>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <TaskComments userId={userId} issue={task.id} />
        </article>
        <SidePanel title="Details">
          <div className={styles.rail}>
            {!asEpic && (
              <Steps
                detail={detail}
                userId={userId}
                approvalHref={approvalHref}
              />
            )}
            <section>
              <h2 className={styles.about}>Task details</h2>
              <DescriptionList
                items={[
                  { label: "Project", value: <Name text={project} isWhole /> },
                  ...(task.parent
                    ? [
                        {
                          label: "Epic",
                          value: (
                            <TextLink href={epicHref}>
                              <Name text={task.parent.title} isWhole />
                            </TextLink>
                          ),
                        },
                      ]
                    : []),
                  ...(!asEpic
                    ? [
                        { label: "Difficulty", value: labels.difficulty },
                        { label: "Risk", value: labels.risk },
                      ]
                    : []),
                  ...(task.waitsFor.length
                    ? [{ label: "Blocked by", value: task.waitsFor.join(", ") }]
                    : []),
                  {
                    label: "Repo",
                    value: plan ? (
                      <Name
                        text={plan.repo.replace(/^github\.com\//, "")}
                        isWhole
                      />
                    ) : (
                      "Not picked yet"
                    ),
                  },
                ]}
              />
            </section>
            <Related detail={detail} userId={userId} requests={requests} />
            <History detail={detail} />
            <SessionHistory sessions={sessions} />
          </div>
        </SidePanel>
      </div>
    </>
  );
}

export default livePage("tasks", TaskPage, "Linear");
