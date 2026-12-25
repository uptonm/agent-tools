import { Icon, SearchField } from "@agent-tools/design-kit";
import { useState } from "react";
import { isEpic, needsYou, type Project, type Task, tasksOf } from "./data";
import { doneOf, Name } from "./parts";
import { blockedBy, board, jump, kindOf, stateOf } from "./queue";
import {
  Below,
  Checks,
  Chip,
  IdLink,
  Mark,
  Needs,
  NextUp,
  Now,
  Page,
  Places,
  type Press,
  Ring,
} from "./ui";

/** Something only the owner can move on: its text one press away, and the press. */
function Decision({
  all,
  task,
  picked,
  onPick,
  onNow,
}: Press & { all: Project[]; task: Task }) {
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a sketch.
    // biome-ignore lint/a11y/useKeyWithClickEvents: the same.
    <article
      className="q-decide"
      onClick={(event) => {
        if (!(event.target as Element).closest("button, a, .ls-pop, .q-below")) {
          onPick(task.id);
        }
      }}
    >
      <div className="what">
        <Chip kind={kindOf(task)} isSmall />
        <IdLink id={task.id} />
        <Name text={task.title} />
      </div>
      <div className="why">
        <span>{stateOf(all, task)}</span>
        <Now all={all} task={task} onPress={() => onNow(task.id)} />
      </div>
      {picked === task.id && (
        <Below all={all} task={task} onNow={() => onNow(task.id)} />
      )}
    </article>
  );
}

/** One small line of the map: a ring, and as little else as tells it apart. */
const Leaf = ({ all, task }: { all: Project[]; task: Task }) => (
  <div className="q-short leaf">
    <Mark task={task} />
    <Chip kind={kindOf(task)} isSmall />
    <IdLink id={task.id} />
    <span className="t" title={`${task.title}. ${stateOf(all, task)}`}>
      <Name text={task.title} />
    </span>
  </div>
);

/** Every project and epic as a ring, opening to what's left in it. */
function Map_({ all }: { all: Project[] }) {
  const [open, setOpen] = useState<string[]>(["Agent Tools: Security"]);
  const toggle = (key: string) =>
    setOpen((before) =>
      before.includes(key)
        ? before.filter((one) => one !== key)
        : [...before, key],
    );
  const left = (task: Task) => task.standing.is !== "done";
  return (
    <div className="q-map">
      {all.map(({ name, done, total, items }) => (
        <section key={name}>
          <button type="button" onClick={() => toggle(name)}>
            <Ring done={done} total={total} />
            <Chip kind="Project" isSmall />
            <span className="t">
              <Name text={name.replace("Agent Tools: ", "")} />
            </span>
            <small>
              {done}/{total}
            </small>
            <Icon
              name={open.includes(name) ? "chevron-down" : "chevron-right"}
              size={14}
            />
          </button>
          {open.includes(name) &&
            items.map((item) =>
              isEpic(item) ? (
                <div key={item.id} className="epic">
                  <div className="head">
                    <Ring done={doneOf(item.tasks)} total={item.tasks.length} />
                    <Chip kind="Epic" isSmall />
                    <IdLink id={item.id} />
                    <button type="button" onClick={() => toggle(item.id)}>
                    <span className="t" title={item.title}>
                      <Name text={item.title} />
                    </span>
                    <small>
                      {doneOf(item.tasks)}/{item.tasks.length}
                    </small>
                    <Icon
                      name={
                        open.includes(item.id)
                          ? "chevron-down"
                          : "chevron-right"
                      }
                      size={14}
                    />
                    </button>
                  </div>
                  {open.includes(item.id) &&
                    item.tasks
                      .filter(left)
                      .map((task) => (
                        <Leaf key={task.id} all={all} task={task} />
                      ))}
                </div>
              ) : (
                left(item) && <Leaf key={item.id} all={all} task={item} />
              ),
            )}
        </section>
      ))}
    </div>
  );
}

/**
 * Direction C: three cards side by side, by who has the ball. Yours to decide,
 * the machines' to do, and the map of everything.
 */
export function DirectionC() {
  const [all, setAll] = useState(() => board("running"));
  const [picked, setPicked] = useState<string>();
  const press: Press = {
    picked,
    onPick: (id) => setPicked(picked === id ? undefined : id),
    onNow: (id) => {
      setAll((before) => jump(before, id));
      setPicked(undefined);
    },
  };
  const tasks = tasksOf(all);
  const approve = tasks.filter(
    (task) => task.standing.is === "open" && !blockedBy(all, task),
  );
  const ideas = tasks.filter((task) => kindOf(task) === "Idea");
  const list = (title: string, found: Task[]) => (
    <section className="q-block">
      <h2>
        {title} <small>{found.length}</small>
      </h2>
      {found.map((task) => (
        <Decision key={task.id} all={all} task={task} {...press} />
      ))}
    </section>
  );
  return (
    <Page all={all}>
      <div className="q-c">
        <div className="q-card yours">
          <header>
            <h1>Your move</h1>
            <small>
              {needsYou(all).length + approve.length + ideas.length}
            </small>
          </header>
          <Needs all={all} />
          {list("Waiting for your yes", approve)}
          {list("Ideas you could spike", ideas)}
        </div>
        <div className="q-card machines">
          <header>
            <h1>In motion</h1>
          </header>
          <Places all={all} />
          <Checks all={all} />
          <NextUp all={all} />
        </div>
        <div className="q-card map">
          <header>
            <h1>Everything</h1>
          </header>
          <SearchField placeholder="Find a task" kbd="/" />
          <Map_ all={all} />
        </div>
      </div>
    </Page>
  );
}
