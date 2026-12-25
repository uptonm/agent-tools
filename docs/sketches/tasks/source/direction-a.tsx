import { SearchField } from "@agent-tools/design-kit";
import { useState } from "react";
import { isEpic, type Project, type Task, tasksOf } from "./data";
import { Name } from "./parts";
import { blockedBy, board, jump, kindOf, next } from "./queue";
import { Checks, Line, Needs, Page, Places, type Press, Ring } from "./ui";

const STAGES: {
  id: string;
  title: string;
  says: string;
  holds: (all: Project[], task: Task) => boolean;
}[] = [
  {
    id: "ready",
    title: "Approved, waiting",
    says: "Starts by itself. By priority.",
    holds: (all, task) =>
      kindOf(task) === "Task" &&
      task.standing.is === "line" &&
      !blockedBy(all, task),
  },
  {
    id: "yes",
    title: "Needs your yes",
    says: "Cut into tasks, not approved. Press a row to read the text.",
    holds: (all, task) =>
      task.standing.is === "open" && !blockedBy(all, task),
  },
  {
    id: "blocked",
    title: "Blocked",
    says: "Waits for another task.",
    holds: (all, task) => Boolean(blockedBy(all, task)),
  },
  {
    id: "spikes",
    title: "Spikes",
    says: "Being researched, or waiting for an idle place.",
    holds: (_, task) => kindOf(task) === "Spike",
  },
  {
    id: "ideas",
    title: "Ideas",
    says: "Nobody has looked into them. Each gets a spike when a place is idle.",
    holds: (_, task) => kindOf(task) === "Idea",
  },
];

/** The epic a task belongs to, or else its project. */
function homeOf(all: Project[], id: string) {
  for (const { name, items } of all) {
    for (const item of items) {
      if (item.id === id) return name.replace("Agent Tools: ", "");
      if (isEpic(item) && item.tasks.some((task) => task.id === id)) {
        return item.title;
      }
    }
  }
  return "";
}

/**
 * Direction A: the river. One column, top to bottom, by where work is in its
 * life rather than which project it's in: what needs you, what's running, and
 * then every stage from the closest to shipping back to a bare idea.
 */
export function DirectionA() {
  const [all, setAll] = useState(() => board("running"));
  const [picked, setPicked] = useState<string>();
  const [only, setOnly] = useState<string>();
  const press: Press = {
    picked,
    onPick: (id) => setPicked(picked === id ? undefined : id),
    onNow: (id) => {
      setAll((before) => jump(before, id));
      setPicked(undefined);
    },
  };
  const ids = next(all).map(({ id }) => id);
  const tasks = tasksOf(
    only ? all.filter(({ name }) => name === only) : all,
  ).filter(({ standing }) => standing.is !== "done");
  return (
    <Page all={all}>
      <div className="q-a">
        <nav className="q-projects" aria-label="Projects">
          <button
            type="button"
            aria-pressed={!only}
            onClick={() => setOnly(undefined)}
          >
            Everything
          </button>
          {all.map(({ name, done, total }) => (
            <button
              key={name}
              type="button"
              aria-pressed={only === name}
              onClick={() => setOnly(only === name ? undefined : name)}
            >
              <Ring done={done} total={total} />
              <Name text={name.replace("Agent Tools: ", "")} />
              <small>
                {done}/{total}
              </small>
            </button>
          ))}
        </nav>
        <div className="river">
          <Needs all={all} />
          <Places all={all} />
          <Checks all={all} />
          <SearchField placeholder="Find a task" kbd="/" />
          {STAGES.map(({ id, title, says, holds }) => {
            const found = tasks
              .filter((task) => holds(all, task))
              .toSorted((one, other) => ids.indexOf(one.id) - ids.indexOf(other.id));
            if (found.length === 0) return null;
            return (
              <section key={id} className={`q-stage ${id}`}>
                <h2>
                  {title} <small>{found.length}</small>
                </h2>
                <p className="ls-help">{says}</p>
                <div className="q-group rows">
                  {found.map((task) => (
                    <Line
                      key={task.id}
                      all={all}
                      task={task}
                      crumb={homeOf(all, task.id)}
                      {...press}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </Page>
  );
}
