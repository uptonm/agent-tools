import {
  BottomSheet,
  Breadcrumb,
  Button,
  EmptyState,
  Icon,
  IconButton,
  SearchField,
  SegmentedControl,
  Tabs,
} from "@agent-tools/design-kit";
import { type CSSProperties, useEffect, useState } from "react";
import { crumbs, Detail, find } from "./detail";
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

  const isPhone = useSize() === "phone";
  const epic = (item: Epic) => {
    const tasks = item.tasks.filter((task) => shows(which, task));
    if (tasks.length === 0) return null;
    const isOpen = !shutEpics.includes(item.id);
    const toStart = openOf(item.tasks);
    const toOpen = item.tasks.length - doneOf(item.tasks);
    const openIt = (event: { target: EventTarget }) => {
      const target = event.target as Element;
      if (target.closest("button, a, .ls-pop, .ls-overlay")) return;
      press.onPick(item.id);
    };
    const toggle = () => {
      setShutEpics((before) =>
        isOpen
          ? [...before, item.id]
          : before.filter((id) => id !== item.id),
      );
    };
    const startAllOfIt = toStart.length > 0 && (
      <Button
        size="sm"
        icon="play"
        onClick={() => press.onStart(toStart.map(({ id }) => id))}
      >
        {`Build all ${toStart.length}`}
      </Button>
    );
    return (
      <div key={item.id} className="q-branch">
        {isPhone ? (
          // biome-ignore lint/a11y/noStaticElementInteractions: a sketch.
          // biome-ignore lint/a11y/useKeyWithClickEvents: the same.
          <div className="q-row epic" onClick={openIt}>
            <div className="q-name">
              <IconButton
                size="sm"
                icon={isOpen ? "chevron-down" : "chevron-right"}
                label={isOpen ? "Fold the epic" : "Unfold the epic"}
                onClick={toggle}
              />
              <Icon name="chevron-right" size={12} />
              <Name text={item.title} />
            </div>
            <div className="q-meta">
              <Chip kind="Epic" isSmall />
              <Ring done={doneOf(item.tasks)} total={item.tasks.length} />
              <span className="q-id">{item.id}</span>
              <span className="q-state">{toOpen} open</span>
              {item.automatic && (
                <AutomaticPopover isOpen={scene === "automatic"} />
              )}
              {startAllOfIt}
            </div>
          </div>
        ) : (
          // biome-ignore lint/a11y/noStaticElementInteractions: a sketch.
          // biome-ignore lint/a11y/useKeyWithClickEvents: the same.
          <div
          className="q-line epic tree"
          style={{ "--level": 1 } as CSSProperties}
          onClick={openIt}
        >
          <span className="q-caret">
            <IconButton
              size="sm"
              icon={isOpen ? "chevron-down" : "chevron-right"}
              label={isOpen ? "Fold the epic" : "Unfold the epic"}
              onClick={toggle}
            />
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
          {startAllOfIt}
        </div>
        )}
        {isOpen && toStart.length > 0 && (
          <p className="q-note">
            Build all {toStart.length} is your yes to each task's text as it is
            now.{isPhone ? "" : " Press a task to read it."}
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
          {isPhone ? (
            `${open} open · ${done}/${total}`
          ) : (
            <>
              {done} of {total} done
              {open > 0 && ` · ${open} open`}
              {ideas > 0 && ` · ${ideas} ${ideas === 1 ? "idea" : "ideas"}`}
            </>
          )}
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

/** The task that the address names. */
const pathId = () => location.pathname.split("/")[3];

/** What scrolls on a phone, and on a task's page. */
const scroller = () => document.querySelector(".ls-shell > .frame > .scroll");

/**
 * Direction B: all tasks as a tree on the left, one line each, and what needs
 * you, who works and what's next on the right.
 */
export function DirectionB({ scene }: { scene: Scene }) {
  const [all, setAll] = useState(() =>
    scene === "empty" ? [] : withNewEpic(board("running")),
  );
  const [opened, setOpened] = useState<string | undefined>(
    () => pathId() ?? (scene === "task" ? "UPT-344" : undefined),
  );
  const [kept, setKept] = useState(0);
  useEffect(() => {
    const back = () => setOpened(pathId());
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, []);
  const open = (id: string) => {
    if (!opened) setKept(scroller()?.scrollTop ?? 0);
    history.pushState(null, "", `/b/task/${id}`);
    setOpened(id);
  };
  const back = () => {
    history.pushState(null, "", "/b");
    setOpened(undefined);
  };
  // A task's page starts at its top, and the list where it was left.
  useEffect(() => {
    scroller()?.scrollTo(0, opened ? 0 : kept);
  }, [opened, kept]);
  const [which, setWhich] = useState<Which>("open");
  const press: Press = {
    onPick: open,
    onNow: (id) => setAll((before) => jump(before, id)),
  };
  // Side by side only where both have room. Otherwise it's one or the other.
  const size = useSize();
  const isWide = size === "wide";
  const isPhone = size === "phone";
  const [sheet, setSheet] = useState(false);
  const [isSeeking, setSeeking] = useState(false);
  const [view, setView] = useState("list");
  const waiting = needsYou(all).length;
  const found = opened ? find(all, opened) : undefined;
  const filters = (["open", "ideas", "done", "all"] as const).map((id) => ({
    id,
    label: `${id[0]?.toUpperCase()}${id.slice(1)}`,
    count: scene === "empty" ? 0 : COUNTS[id],
  }));
  const views = (now: string) => (
    <SegmentedControl
      label="What to show"
      value={view}
      onChange={setView}
      options={[
        { value: "list", label: "Tasks" },
        { value: "now", label: now },
      ]}
    />
  );
  return (
    <Page
      all={all}
      isOpen={scene === "settings"}
      adapts
      trail={
        found && !isPhone ? (
          <Breadcrumb items={crumbs(found, back, open)} />
        ) : undefined
      }
    >
      {found && isPhone && (
        <div className="q-top">
          <IconButton icon="chevron-left" label="Back to Tasks" onClick={back} />
          <span className="where">{found.task.id}</span>
        </div>
      )}
      {found && (
        <Detail
          all={all}
          found={found}
          onOpen={open}
          onBack={back}
          onStart={(ids) => setAll((before) => startAll(before, ids))}
          press={press}
        />
      )}
      <div className={isWide ? "q-b" : "q-b one"} hidden={Boolean(found)}>
        {size === "middle" && (
          <div className="q-switch">
            {views(waiting > 0 ? `Now · ${waiting} for you` : "Now")}
          </div>
        )}
        {isPhone && (
          <div className="q-top">
            {isSeeking ? (
              <>
                <SearchField placeholder="Find a task" autoFocus />
                <IconButton
                  icon="x"
                  label="Close search"
                  onClick={() => setSeeking(false)}
                />
              </>
            ) : (
              <>
                {views(waiting > 0 ? `Now · ${waiting}` : "Now")}
                <span className="ls-grow" />
                {view === "list" && (
                  <>
                    <Button size="sm" icon="filter" onClick={() => setSheet(true)}>
                      {filters.find(({ id }) => id === which)?.label}
                    </Button>
                    <IconButton
                      icon="search"
                      label="Find a task"
                      onClick={() => setSeeking(true)}
                    />
                  </>
                )}
              </>
            )}
            <BottomSheet
              open={sheet}
              onClose={() => setSheet(false)}
              title="Which tasks"
              items={filters.map(({ id, label, count }) => ({
                label,
                description: `${count} of them`,
                checked: which === id,
                onSelect: () => {
                  setWhich(id);
                  setSheet(false);
                },
              }))}
            />
          </div>
        )}
        <div className="q-list" hidden={!isWide && view !== "list"}>
          {!isPhone && (
            <div className="q-bar">
              <Tabs
                label="Which tasks"
                value={which}
                onChange={(id: string) => setWhich(id as Which)}
                items={filters}
              />
              <span className="ls-grow" />
              <SearchField placeholder="Find a task" kbd="/" />
            </div>
          )}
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
          onClick={(event) => {
            const target = event.target as Element;
            const id = target.closest<HTMLElement>("[data-open]")?.dataset.open;
            const button = target.closest("button");
            // A press that asks the owner to look goes to the task too.
            const isLook = /^(Read it|Answer)$/.test(button?.textContent ?? "");
            if (id && !target.closest("a") && (!button || isLook)) open(id);
          }}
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
