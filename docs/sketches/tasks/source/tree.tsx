import { type ReactNode, useState } from "react";
import {
  type Epic,
  isEpic,
  PLACES,
  type Project,
  placesTaken,
  type Task,
} from "./data";
import {
  Caption,
  count,
  doneOf,
  EpicRow,
  Folded,
  openOf,
  ProjectRow,
  TaskRow,
} from "./parts";

export interface TreeProps {
  projects: Project[];
  /** Rows say the model and since when, where no column next to the list does. */
  isWide?: boolean;
  /** The task that's picked: its text is open, below it or beside the list. */
  picked?: string;
  onPick?: (id: string) => void;
  /** What opens below a picked task. Without it, the row is only marked. */
  below?: (task: Task) => ReactNode;
  /** The task whose menu of models is open, for a picture. */
  menuOn?: string;
  /** The epic whose press is the main action in sight. */
  mainEpic?: string;
  /** Replaces the Automatic mark of an epic, such as with its popover. */
  marks?: Record<string, ReactNode>;
  /** Only these projects, for a page that shows one at a time. */
  hasProjectRows?: boolean;
  onDelegate?: (ids: string[]) => void;
}

/** In which order an epic's tasks would start, for the look before the press. */
function order(epic: Epic, free: number) {
  const open = openOf(epic.tasks);
  const ready = open.filter(({ after }) => !after);
  return [
    {
      words:
        free > 0
          ? `Start at once: ${count(free, "place is", "places are")} free`
          : "Start when a place gets free",
      tasks: ready.slice(0, Math.max(free, 0)),
    },
    {
      words: "Then, as places get free",
      tasks: ready.slice(Math.max(free, 0)),
    },
    {
      words: "After the tasks that block them",
      tasks: open.filter(({ after }) => after),
    },
  ].filter(({ tasks }) => tasks.length > 0);
}

/**
 * New: all tasks as a tree. Project, epic, task. Done ones are folded, and an
 * epic that nobody delegated yet shows in which order its tasks would start.
 */
export function Tree(props: TreeProps) {
  const { projects, hasProjectRows = true } = props;
  const [shut, setShut] = useState(
    () =>
      new Set([
        ...projects.filter(({ isShut }) => isShut).map(({ name }) => name),
        ...projects.flatMap(({ items }) =>
          items
            .filter((item) => isEpic(item) && item.isShut)
            .map(({ id }) => id),
        ),
      ]),
  );
  const toggle = (key: string) =>
    setShut((before) => {
      const next = new Set(before);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const free = PLACES - placesTaken(projects);
  const base = hasProjectRows ? 1 : 0;

  const row = (task: Task, level: number) => (
    <div key={task.id}>
      <TaskRow
        task={task}
        level={level}
        isWide={props.isWide}
        isPicked={props.picked === task.id}
        hasMenuOpen={props.menuOn === task.id}
        onPick={() => props.onPick?.(task.id)}
        onDelegate={() => props.onDelegate?.([task.id])}
      />
      {props.picked === task.id && props.below?.(task)}
    </div>
  );

  const epic = (item: Epic) => {
    const isOpen = !shut.has(item.id);
    const open = openOf(item.tasks);
    const done = doneOf(item.tasks);
    const ideas = item.tasks.filter(({ standing }) => standing.is === "idea");
    // Nothing of it was delegated yet: show the order in which it would start.
    const isBefore =
      open.length > 0 &&
      item.tasks.every(({ standing }) =>
        ["open", "idea", "done"].includes(standing.is),
      );
    return (
      <div key={item.id}>
        <EpicRow
          epic={item}
          level={base}
          isOpen={isOpen}
          isMain={props.mainEpic === item.id}
          hasSum={props.isWide || !isOpen}
          mark={props.marks?.[item.id]}
          onToggle={() => toggle(item.id)}
          onDelegate={() => props.onDelegate?.(open.map(({ id }) => id))}
        />
        {isOpen && isBefore && (
          <>
            <p className="sk-yes" style={{ paddingLeft: (base + 1) * 20 + 8 }}>
              One press is your yes to all {open.length} texts, as they are now.
              Open a task to read it.
            </p>
            {order(item, free).map(({ words, tasks }) => (
              <div key={words}>
                <Caption level={base + 1}>{words}</Caption>
                {tasks.map((task) => row(task, base + 1))}
              </div>
            ))}
            <Folded level={base + 1}>
              {[
                ideas.length > 0 &&
                  `${count(ideas.length, "idea stays", "ideas stay")} out`,
                done > 0 && `${done} done`,
              ]
                .filter(Boolean)
                .join(", ")}
            </Folded>
          </>
        )}
        {isOpen && !isBefore && (
          <>
            {item.tasks
              .filter(({ standing }) => standing.is !== "done")
              .map((task) => row(task, base + 1))}
            {done > 0 && <Folded level={base + 1}>{done} done</Folded>}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="sk-tree">
      {projects.map((project) => {
        const isOpen = !shut.has(project.name);
        return (
          <section key={project.name} className="sk-group">
            {hasProjectRows && (
              <ProjectRow
                project={project}
                isOpen={isOpen}
                onToggle={() => toggle(project.name)}
              />
            )}
            {isOpen &&
              project.items.map((item) =>
                isEpic(item) ? epic(item) : row(item, base),
              )}
            {isOpen && project.done > 0 && project.items.length > 0 && (
              <Folded level={base}>
                {project.done -
                  project.items
                    .flatMap((item) => (isEpic(item) ? item.tasks : [item]))
                    .filter(({ standing }) => standing.is === "done")
                    .length}{" "}
                more done
              </Folded>
            )}
          </section>
        );
      })}
    </div>
  );
}
