import {
  Button,
  EmptyState,
  Icon,
  SearchField,
  SegmentedControl,
  Tabs,
} from "@agent-tools/design-kit";
import { type CSSProperties, useState } from "react";
import {
  COUNTS,
  type Epic,
  isEpic,
  needsYou,
  type Project,
  type Task,
} from "./data";
import { doneOf, Name, openOf } from "./parts";
import { board, jump, kindOf, startAll, withNewEpic } from "./queue";
import { useSize } from "./responsive";
import {
  AutomaticPopover,
  Checks,
  Chip,
  IdLink,
  Line,
  Needs,
  NextUp,
  Page,
  Places,
  type Press,
  Ring,
} from "./ui";

export type Scene =
  | "live"
  | "task"
  | "menu"
  | "automatic"
  | "settings"
  | "empty";

type Which = "open" | "ideas" | "done" | "all";

const shows = (which: Which, task: Task) =>
  which === "all" ||
  (which === "done"
    ? task.standing.is === "done"
    : which === "ideas"
      ? kindOf(task) === "Idea"
      : task.standing.is !== "done");

/** A project as a panel of its own, with its epics and tasks in it. */
function Group({
  all,
  project,
  which,
  scene,
  ...press
}: Press & {
  /** The press that approves and starts every task of an epic. */
  onStart: (ids: string[]) => void;
  all: Project[];
  project: Project;
  which: Which;
  scene: Scene;
}) {
  const { name, repo, total, done, ideas = 0, items } = project;
  const [isShut, setShut] = useState(Boolean(project.isShut));
  const [shutEpics, setShutEpics] = useState<string[]>([]);
  const listedDone = items
    .flatMap((item) => (isEpic(item) ? item.tasks : [item]))
    .filter(({ standing }) => standing.is === "done").length;
  const moreDone = done - listedDone;
  const open = total - done - ideas;

  const epic = (item: Epic) => {
    const tasks = item.tasks.filter((task) => shows(which, task));
    if (tasks.length === 0) return null;
    const isOpen = !shutEpics.includes(item.id);
    const toStart = openOf(item.tasks);
    return (
      <div key={item.id}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a sketch. */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: the same. */}
        <div
          className="q-line epic tree"
          style={{ "--level": 1 } as CSSProperties}
          onClick={(event) => {
            if ((event.target as Element).closest("button, a, .ls-pop, .ls-overlay")) return;
            setShutEpics((before) =>
              isOpen
                ? [...before, item.id]
                : before.filter((id) => id !== item.id),
            );
          }}
        >
          <span className="q-caret">
            <Icon name={isOpen ? "chevron-down" : "chevron-right"} size={14} />
          </span>
          <Ring done={doneOf(item.tasks)} total={item.tasks.length} />
          <Chip kind="Epic" />
          <IdLink id={item.id} />
          <span className="q-title">
            <Name text={item.title} />
            {item.automatic && (
              <AutomaticPopover isOpen={scene === "automatic"} />
            )}
          </span>
          <span className="q-state">
            {doneOf(item.tasks)} of {item.tasks.length} done
          </span>
          {toStart.length > 0 && (
            <Button
              size="sm"
              icon="play"
              onClick={() => press.onStart(toStart.map(({ id }) => id))}
            >
              {`Build all ${toStart.length}`}
            </Button>
          )}
        </div>
        {isOpen && toStart.length > 0 && (
          <p className="q-note">
            Build all {toStart.length} is your yes to each task's text as it is
            now. Press a task to read it.
          </p>
        )}
        {isOpen &&
          tasks.map((task) => (
            <Line key={task.id} all={all} task={task} level={2} {...press} />
          ))}
      </div>
    );
  };

  const rows = items.map((item) =>
    isEpic(item) ? (
      epic(item)
    ) : shows(which, item) ? (
      <Line key={item.id} all={all} task={item} level={1} {...press} />
    ) : null,
  );
  if (which === "ideas" && ideas === 0) return null;

  return (
    <section className="q-group">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a sketch. */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the same. */}
      <header
        onClick={(event) => {
          if (!(event.target as Element).closest("button")) setShut(!isShut);
        }}
      >
        <span className="q-caret">
          <Icon name={isShut ? "chevron-right" : "chevron-down"} size={14} />
        </span>
        <Ring done={done} total={total} />
        <Chip kind="Project" />
        <Name text={name} />
        <span className="count">
          {done} of {total} done
          {open > 0 && ` · ${open} open`}
          {ideas > 0 && ` · ${ideas} ${ideas === 1 ? "idea" : "ideas"}`}
        </span>
        {!repo && (
          <Button size="sm" icon="branch">
            Pick its repo
          </Button>
        )}
      </header>
      {!isShut && items.length > 0 && (
        <div className="rows">
          {rows}
          {(which === "done" || which === "all") && moreDone > 0 && (
            <p className="q-more">{moreDone} more done</p>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Direction B: all tasks as a tree on the left, one line each, and what needs
 * you, who works and what's next on the right.
 */
export function DirectionB({ scene }: { scene: Scene }) {
  const [all, setAll] = useState(() =>
    scene === "empty" ? [] : withNewEpic(board("running")),
  );
  const [picked, setPicked] = useState<string | undefined>(
    { task: "UPT-344", menu: "UPT-344" }[scene as string],
  );
  const [which, setWhich] = useState<Which>("open");
  const press: Press = {
    picked,
    onPick: (id) => setPicked(picked === id ? undefined : id),
    onNow: (id) => {
      setAll((before) => jump(before, id));
      setPicked(undefined);
    },
  };
  // Side by side only where both have room. Otherwise it's one or the other.
  const isWide = useSize() === "wide";
  const [view, setView] = useState("list");
  const waiting = needsYou(all).length;
  return (
    <Page all={all} isOpen={scene === "settings"} adapts>
      <div className={isWide ? "q-b" : "q-b one"}>
        {!isWide && (
          <div className="q-switch">
            <SegmentedControl
              label="What to show"
              value={view}
              onChange={setView}
              options={[
                { value: "list", label: "Tasks" },
                {
                  value: "now",
                  label: waiting > 0 ? `Now · ${waiting} for you` : "Now",
                },
              ]}
            />
          </div>
        )}
        <div className="q-list" hidden={!isWide && view !== "list"}>
          <div className="q-bar">
            <Tabs
              label="Which tasks"
              value={which}
              onChange={(id: string) => setWhich(id as Which)}
              items={(["open", "ideas", "done", "all"] as const).map((id) => ({
                id,
                label: `${id[0]?.toUpperCase()}${id.slice(1)}`,
                count: scene === "empty" ? 0 : COUNTS[id],
              }))}
            />
            <span className="ls-grow" />
            <SearchField placeholder="Find a task" kbd="/" />
          </div>
          {scene === "empty" ? (
            <EmptyState
              icon="checklist"
              title="No tasks yet"
              actions={
                <Button variant="primary" href="#connectors">
                  Connect Linear
                </Button>
              }
            >
              Every project in your Linear shows up here, with its epics and
              tasks.
            </EmptyState>
          ) : (
            all.map((project) => (
              <Group
                key={project.name}
                all={all}
                project={project}
                which={which}
                scene={scene}
                {...press}
                onStart={(ids) => setAll((before) => startAll(before, ids))}
              />
            ))
          )}
        </div>
        <aside
          className="q-now"
          aria-label="Now"
          hidden={!isWide && view !== "now"}
        >
          <Needs all={all} />
          <Places all={all} />
          <Checks all={all} />
          <NextUp all={all} />
        </aside>
      </div>
    </Page>
  );
}
