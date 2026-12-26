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
import { PageHeader } from "../../../../design/page-header";
import { SubmitButton } from "../../../../design/submit-button";
import { repoOf } from "../../../../queue/github";
import { labelChips, poolsOf } from "../../../../queue/labels";
import { standOf } from "../../../../queue/overview";
import { ownersMerge } from "../../../../queue/runs";
import { taskDetailOf } from "../../../../queue/task-detail";
import { MOST_TEXT } from "../../../../queue/text";
import { ago } from "../../../../server/time";
import { workersOf } from "../../../../workers";
import type { WorkerModel } from "../../../../workers/workers";
import { TaskLabels } from "../../../task-labels";
import { Name, UntrustedMarkdown } from "../../../untrusted";
import { listAddress, taskAddress } from "../task-address";
import { LinearNumber, statusText, TaskModel, TypeChip } from "../task-list";
import { pressNow, stopFromTask } from "./actions";
import styles from "./page.module.css";
import { TaskText } from "./task-text";

export const metadata = { title: "Task" };

type Detail = NonNullable<Awaited<ReturnType<typeof taskDetailOf>>>;

async function Steps({ detail, userId }: { detail: Detail; userId: string }) {
  const { kind, author, reader, routing } = detail;
  const ids = [author, reader].flatMap((run) => (run ? [run.model] : []));
  const offered =
    ids.length > 0
      ? await workersOf(userId)
          .models(ids)
          .catch((): readonly WorkerModel[] => [])
      : [];
  const modelName = (id: string) => (
    <TaskModel model={id} offered={offered.find((model) => model.id === id)} />
  );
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
      who: author ? modelName(author.model) : `The ${builderPool} pool`,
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
        who: reader ? modelName(reader.model) : `The ${reviewerPool} pool`,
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
          <TextLink href="/approvals">Needs your merge</TextLink>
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

export default async function TaskPage({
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
  const {
    task,
    kind,
    descendants,
    open,
    author,
    plan,
    approved,
    priority,
    action,
  } = detail;
  const back = listAddress(query.list);
  const project = task.project?.name ?? "Without a project";
  const epicHref = task.parent ? taskAddress(task.parent.id, back) : undefined;
  const asEpic = kind === "Epic";
  const standing = open && standOf(open);
  const status = asEpic
    ? `${descendants.filter((child) => child.state === "completed").length} of ${descendants.length} done`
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
  const pull = author?.pullRequest;
  const help = asEpic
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
            <TextLink href="/approvals">Answer in Approvals</TextLink>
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
        </article>
        <aside className={styles.rail}>
          {!asEpic && <Steps detail={detail} userId={userId} />}
          <section>
            <h2>Details</h2>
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
                {
                  label: "In Linear",
                  value: <LinearNumber task={task.identifier} url={task.url} />,
                },
                ...(pull && repoOf(pull)
                  ? [
                      {
                        label: "Pull request",
                        value: (
                          <TextLink href={pull}>
                            #{pull.split("/").at(-1)}
                          </TextLink>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </section>
          <History detail={detail} />
        </aside>
      </div>
    </>
  );
}
