import type { ReactNode } from "react";
/**
 * New: a task, or an epic, on a page of its own. Its text and its press on the
 * left; where it stands, what it is and what happened to it on the right.
 */

import {
  Breadcrumb,
  Button,
  DescriptionList,
  StatusIcon,
  Switch,
} from "@agent-tools/design-kit";
import { type Epic, isEpic, type Project, type Task, TEXTS } from "./data";
import { Model } from "./marks";
import { BUILDERS, REVIEWERS } from "./models";
import { doneOf, Name, openOf, TaskText } from "./parts";
import { blockedBy, kindOf, labelsOf, nowOf, stateOf } from "./queue";
import { Chip, IdLink, Labels, Line, Mark, Now, type Press, Ring } from "./ui";

export interface Found {
  project: Project;
  epic?: Epic;
  task: Task;
}

/** Where a task or an epic is in the tree. */
export function find(all: Project[], id: string): Found | undefined {
  for (const project of all) {
    for (const item of project.items) {
      if (item.id === id) return { project, task: item };
      if (!isEpic(item)) continue;
      const task = item.tasks.find((one) => one.id === id);
      if (task) return { project, epic: item, task };
    }
  }
  return undefined;
}

export const crumbs = (
  { project, epic, task }: Found,
  onBack: () => void,
  onOpen: (id: string) => void,
) => [
  { label: "Tasks", icon: "checklist", onClick: onBack },
  { label: project.name, onClick: onBack },
  ...(epic ? [{ label: epic.title, onClick: () => onOpen(epic.id) }] : []),
  { label: task.id },
];

/** The four steps of a task, and who does each. */
function Steps({ task }: { task: Task }) {
  const { standing } = task;
  const { difficulty, isSensitive } = labelsOf(task.id);
  const at =
    standing.is === "done"
      ? 4
      : standing.is === "works"
        ? standing.step
        : standing.is === "you"
          ? 2
          : -1;
  const builder =
    standing.is === "works" && standing.step === 0
      ? standing.model
      : at > 0
        ? (BUILDERS[difficulty][0]?.model ?? "")
        : `The ${difficulty} pool`;
  const reviewer =
    at > 1
      ? (REVIEWERS[isSensitive ? "Sensitive" : "Routine"][1]?.model ?? "")
      : `The ${isSensitive ? "Sensitive" : "Routine"} pool`;
  const steps = [
    ["Build", builder],
    ["Review", reviewer],
    ["Checks", "On the pull request"],
    ["Merge", isSensitive ? "After you've read it" : "When checks pass"],
  ];
  return (
    <section>
      <h2>Build, review and checks</h2>
      <ol className="q-steps">
        {steps.map(([name, who], index) => (
          <li key={name} className={index === at ? "now" : undefined}>
            <StatusIcon
              status={
                index < at ? "done" : index === at ? "progress" : "todo"
              }
              size={14}
            />
            <span className="step">{name}</span>
            <span className="who">
              <Model model={who ?? ""} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** What happened to it, newest first. Made up, from where it stands. */
function History({ task, epic }: { task: Task; epic?: Epic }) {
  const whole = isEpic(task);
  const { standing } = task;
  const events: [ReactNode, string][] = [];
  if (!whole && standing.is === "works") {
    if (standing.step >= 2) events.push(["Review passed", "4 min ago"]);
    if (standing.step >= 1) events.push(["Built, pull request up", "9 min ago"]);
    events.push([
      <>
        Started on <Model model={standing.model} />
      </>,
      `${standing.since} ago`,
    ]);
  }
  if (!whole && standing.is === "you") events.push(["Stopped to wait for you", "1 h ago"]);
  if (epic?.automatic && standing.is !== "idea") {
    events.push(["Picked up by itself", "Yesterday"]);
  }
  const { difficulty, isSensitive } = labelsOf(task.id);
  if (!whole) {
    const risk = isSensitive ? "Sensitive" : "Routine";
    events.push([`Labelled ${difficulty}, ${risk}`, "Dec 21"]);
  } else if (task.automatic) {
    events.push(["Set to pick up new tasks by itself", "Dec 22"]);
  }
  events.push([
    standing.is === "idea" ? "Added as an idea" : "Written in Linear",
    "Dec 21",
  ]);
  return (
    <section>
      <h2>History</h2>
      <ul className="q-history">
        {events.map(([what, when]) => (
          <li key={String(when) + events.findIndex(([one]) => one === what)}>
            <span>{what}</span>
            <time>{when}</time>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Detail({
  all,
  found,
  onOpen,
  onBack,
  onStart,
  press,
}: {
  all: Project[];
  found: Found;
  onOpen: (id: string) => void;
  onBack: () => void;
  onStart: (ids: string[]) => void;
  press: Press;
}) {
  const { project, epic, task } = found;
  const whole = isEpic(task) ? task : undefined;
  const { standing } = task;
  const { difficulty, isSensitive } = labelsOf(task.id);
  const blocked = blockedBy(all, task);
  const what = whole ? undefined : nowOf(all, task);
  const toStart = whole ? openOf(whole.tasks) : [];
  const state = whole
    ? `${doneOf(whole.tasks)} of ${whole.tasks.length} done`
    : (stateOf(all, task).split(" Blocked")[0] ?? "");
  return (
    <div className="q-detail">
      <article>
        <div className="q-crumbs">
          <Breadcrumb items={crumbs(found, onBack, onOpen).slice(1, -1)} />
        </div>
        <h1>
          <Name text={task.title} />
        </h1>
        <div className="facts">
          <Chip kind={whole ? "Epic" : kindOf(task)} />
          {whole ? (
            <Ring done={doneOf(whole.tasks)} total={whole.tasks.length} />
          ) : (
            <Mark task={task} />
          )}
          <IdLink id={task.id} />
          <span className={standing.is === "you" ? "q-state you" : "q-state"}>
            {blocked ? `Blocked by ${task.after?.[0]}` : state}
          </span>
          {!whole && <Labels id={task.id} />}
        </div>

        {standing.is === "you" && !whole && (
          <div className="q-ask">
            <p>{standing.more ?? standing.words}</p>
            <div>
              <Button size="sm" variant="primary">
                {standing.press === "Answer" ? "Yes, ask" : "Let it merge"}
              </Button>
              <Button size="sm">
                {standing.press === "Answer" ? "No" : "Turn it down"}
              </Button>
            </div>
          </div>
        )}
        {what && (
          <div className="acts">
            <Now
              all={all}
              task={task}
              isMain
              onPress={() => press.onNow(task.id)}
            />
            <p className="ls-help">
              {standing.is === "open"
                ? `${what} is your yes to the text below, exactly as it is now. It takes the next free place.`
                : "It takes the next free place."}
            </p>
          </div>
        )}
        {!whole && standing.is === "works" && (
          <div className="acts">
            <Button size="sm">Stop</Button>
          </div>
        )}
        {whole && (
          <div className="acts">
            {toStart.length > 0 && (
              <Button
                size="sm"
                variant="primary"
                icon="play"
                onClick={() => onStart(toStart.map(({ id }) => id))}
              >
                {`Build all ${toStart.length}`}
              </Button>
            )}
            {toStart.length > 0 && (
              <p className="ls-help">
                Your yes to each task's text as it is now.
              </p>
            )}
            <Switch
              end
              defaultChecked={Boolean(whole.automatic)}
              label="Pick up new tasks by itself"
              help="Every new task in this epic starts without your press. Nothing of it is merged before you've read it."
            />
          </div>
        )}

        <TaskText
          text={
            TEXTS[task.id] ??
            (whole
              ? "What the check finds each week goes here, one task for each finding."
              : "What it's for, in two or three sentences, as it's written in Linear.\n\nDone when it works on a phone too, and a test holds it.")
          }
        />

        {whole && (
          <section className="q-group">
            <div className="rows">
              {whole.tasks
                .filter((one) => one.standing.is !== "done")
                .map((one) => (
                  <Line
                    key={one.id}
                    all={all}
                    task={one}
                    level={1}
                    {...press}
                  />
                ))}
            </div>
          </section>
        )}
      </article>
      <aside>
        {!whole && <Steps task={task} />}
        <section>
          <h2>Details</h2>
          <DescriptionList
            items={[
              { label: "Project", value: project.name },
              ...(epic ? [{ label: "Epic", value: epic.title }] : []),
              ...(whole
                ? []
                : [
                    { label: "Difficulty", value: difficulty },
                    {
                      label: "Risk",
                      value: isSensitive ? "Sensitive" : "Routine",
                    },
                  ]),
              ...(task.after?.length
                ? [{ label: "Blocked by", value: task.after.join(", ") }]
                : []),
              { label: "Repo", value: project.repo ?? "Not picked yet" },
              { label: "In Linear", value: <IdLink id={task.id} /> },
            ]}
          />
        </section>
        <History task={task} epic={epic} />
      </aside>
    </div>
  );
}
