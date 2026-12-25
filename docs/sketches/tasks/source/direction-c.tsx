import { Button, Icon, ListRow } from "@agent-tools/design-kit";
import { Fragment, useState } from "react";
import {
  delegate,
  type Epic,
  findTask,
  isEpic,
  needsYou,
  type Project,
  projects,
  type Task,
} from "./data";
import { AutomaticPopover } from "./direction-b";
import { NeedsYou } from "./live";
import { TaskBelow } from "./open-task";
import {
  count,
  doneOf,
  EpicRow,
  Folded,
  MiniProgress,
  Name,
  openOf,
  TaskRow,
} from "./parts";
import { QueueSettings } from "./settings";
import { Shell } from "./shell";

/** The stages that an epic's tasks go through, in the order of the list. */
const STAGES: { name: string; has: (task: Task) => boolean }[] = [
  { name: "Waits for you", has: ({ standing }) => standing.is === "you" },
  { name: "Under way", has: ({ standing }) => standing.is === "works" },
  { name: "In line", has: ({ standing }) => standing.is === "line" },
  { name: "After others", has: ({ standing }) => standing.is === "waits" },
  { name: "Not delegated", has: ({ standing }) => standing.is === "open" },
  { name: "Ideas", has: ({ standing }) => standing.is === "idea" },
];

/** The same, from left to right: where this epic's tasks are now. */
function Flow({ epic }: { epic: Epic }) {
  const of = (...kinds: string[]) =>
    epic.tasks.filter(({ standing }) => kinds.includes(standing.is)).length;
  const stages = [
    { name: "not delegated", n: of("open") },
    { name: "wait", n: of("line", "waits") },
    { name: "under way", n: of("works") },
    { name: "for you", n: of("you"), you: true },
    { name: "done", n: of("done") },
  ].filter(({ n }) => n > 0);
  return (
    <div className="sk-flow">
      {stages.map(({ name, n, you }, index) => (
        <Fragment key={name}>
          {index > 0 && <Icon name="arrow-right" size={12} />}
          <span className={you ? "stage you" : "stage"}>
            <b>{n}</b> {name}
          </span>
        </Fragment>
      ))}
    </div>
  );
}

const openCount = ({ total, done, ideas = 0 }: Project) => total - done - ideas;

/**
 * Direction C: one project at a time. Its epics are lists in the order in which
 * their tasks move, with the workers in the rows.
 */
export function DirectionC() {
  const [all, setAll] = useState(() => projects("running"));
  const [at, setAt] = useState("Agent Tools: Connectors");
  const [picked, setPicked] = useState<string | undefined>();
  const [hasSettings, setSettings] = useState(false);
  const project = all.find(({ name }) => name === at) ?? all[0];
  if (!project) return null;
  const press = (ids: string[]) => setAll((before) => delegate(before, ids));
  const row = (task: Task) => (
    <div key={task.id}>
      <TaskRow
        task={task}
        level={0}
        isWide
        isPicked={picked === task.id}
        onPick={() => setPicked(picked === task.id ? undefined : task.id)}
        onDelegate={() => press([task.id])}
      />
      {picked === task.id && findTask(all, task.id) && (
        <TaskBelow
          task={task}
          level={0}
          projects={all}
          onDelegate={() => press([task.id])}
        />
      )}
    </div>
  );
  return (
    <Shell
      waiting={needsYou(all).length}
      actions={
        <Button size="sm" icon="sliders" onClick={() => setSettings(true)}>
          Queue settings
        </Button>
      }
    >
      <div className="sk-c">
        <nav className="sk-projects" aria-label="Projects">
          {all.map((each) => {
            const yours = needsYou([each]).length;
            return (
              <ListRow
                key={each.name}
                selected={each.name === at}
                onClick={() => setAt(each.name)}
                title={<Name text={each.name.replace("Agent Tools: ", "")} />}
                trail={
                  <>
                    {(each.automatic ||
                      each.items.some(
                        (item) => isEpic(item) && item.automatic,
                      )) && <Icon name="zap" size={12} label="Automatic" />}
                    {yours > 0 && (
                      <span className="sk-you">{yours} for you</span>
                    )}
                    <span className="sk-quiet">{openCount(each)}</span>
                  </>
                }
              />
            );
          })}
        </nav>
        <div className="sk-epics">
          <NeedsYou projects={all} />
          <div className="sk-epics-head">
            <h2>{project.name}</h2>
            <span className="sk-quiet">{project.repo}</span>
            <span className="ls-grow" />
            <MiniProgress done={project.done} total={project.total} />
          </div>
          {project.items.filter(isEpic).map((epic) =>
            epic.standing.is === "idea" ? null : (
              <section key={epic.id} className="sk-block ls-card flush">
                <EpicRow
                  epic={epic}
                  level={0}
                  isOpen
                  hasSum={false}
                  mark={epic.automatic ? <AutomaticPopover /> : undefined}
                  onDelegate={() => press(openOf(epic.tasks).map((t) => t.id))}
                />
                <Flow epic={epic} />
                {STAGES.map(({ name, has }) => {
                  const tasks = epic.tasks.filter(has);
                  return tasks.length === 0 ? null : (
                    <div key={name}>
                      <div className="sk-stage-name">{name}</div>
                      {tasks.map(row)}
                    </div>
                  );
                })}
                {doneOf(epic.tasks) > 0 && (
                  <Folded level={0}>{doneOf(epic.tasks)} done</Folded>
                )}
              </section>
            ),
          )}
          {project.items.some(
            (item) => !isEpic(item) || item.standing.is === "idea",
          ) && (
            <section className="sk-block ls-card flush">
              <div className="sk-stage-name">Not in an epic</div>
              {project.items
                .filter((item) => !isEpic(item) || item.standing.is === "idea")
                .map(row)}
              <Folded level={0}>
                {count(project.done, "task", "tasks")} done in this project
              </Folded>
            </section>
          )}
        </div>
      </div>
      {hasSettings && <QueueSettings onClose={() => setSettings(false)} />}
    </Shell>
  );
}
