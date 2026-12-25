import {
  Button,
  EmptyState,
  IconButton,
  Popover,
  SearchField,
  Switch,
  Tabs,
} from "@agent-tools/design-kit";
import { useState } from "react";
import {
  COUNTS,
  delegate,
  isEpic,
  needsYou,
  type Project,
  projects,
} from "./data";
import { NeedsYou, Next, UnderWay } from "./live";
import { TaskBelow } from "./open-task";
import { SettingsBody } from "./settings";
import { Shell } from "./shell";
import { Tree } from "./tree";

export type Scene =
  | "live"
  | "task"
  | "menu"
  | "before"
  | "running"
  | "automatic"
  | "settings"
  | "empty";

const SECURITY = "Agent Tools: Security";
const CONNECTORS = "Agent Tools: Connectors";

/** Which projects and epics a picture has open. */
function shown(scene: Scene): Project[] {
  const all = projects(scene === "before" ? "before" : "running");
  const shut = (name: string, isShut: boolean) => {
    for (const project of all) {
      if (project.name === name) project.isShut = isShut;
      for (const item of project.items) {
        if (isEpic(item) && item.id === name) item.isShut = isShut;
      }
    }
  };
  if (scene === "before" || scene === "running") shut(SECURITY, true);
  if (scene === "task" || scene === "menu" || scene === "automatic")
    shut("UPT-300", true);
  if (scene === "empty") return [];
  return all;
}

/** What "Automatic" means, where it's switched. */
export const AutomaticPopover = ({ isOpen }: { isOpen?: boolean }) => (
  <span className="sk-auto">
    <Popover
      defaultOpen={isOpen}
      width={328}
      label="Automatic"
      trigger={
        <Button size="sm" icon="zap">
          Automatic
        </Button>
      }
    >
      <Switch
        end
        defaultChecked
        label="Pick up new tasks by itself"
        help="Every new task in this epic starts without your press, whoever wrote it. Nothing of it is merged before you've read it."
      />
      <p className="ls-help sk-since">
        On since Dec 12. 14 tasks started by themselves, and 12 of them are
        merged.
      </p>
    </Popover>
  </span>
);

/**
 * Direction B: two columns that both stay. All tasks on the left, and what
 * needs you, what's under way and what's next on the right. A task's text
 * opens right below its row.
 */
export function DirectionB({ scene }: { scene: Scene }) {
  const [all, setAll] = useState(() => shown(scene));
  const [picked, setPicked] = useState<string | undefined>(
    { task: "UPT-344", menu: "UPT-344" }[scene as string],
  );
  const [hasSettings, setSettings] = useState(scene === "settings");
  const press = (ids: string[]) => {
    setAll((before) => delegate(before, ids));
    setPicked(undefined);
  };
  return (
    <Shell
      waiting={needsYou(all).length}
      actions={
        <Button
          size="sm"
          icon="sliders"
          aria-expanded={hasSettings}
          onClick={() => setSettings((isOpen) => !isOpen)}
        >
          Queue settings
        </Button>
      }
      isUncovered={hasSettings}
      under={
        <>
          <div className="top">
            <h2>Queue settings</h2>
            <IconButton
              icon="x"
              label="Close"
              onClick={() => setSettings(false)}
            />
          </div>
          <div className="scroll">
            <SettingsBody />
          </div>
        </>
      }
    >
      <div className="sk-b">
        <div className="sk-list">
          <div className="sk-bar">
            <Tabs
              label="Which tasks"
              items={[
                { id: "open", label: "Open", count: COUNTS.open },
                { id: "ideas", label: "Ideas", count: COUNTS.ideas },
                { id: "done", label: "Done", count: COUNTS.done },
                { id: "all", label: "All", count: COUNTS.all },
              ].map((tab) => (scene === "empty" ? { ...tab, count: 0 } : tab))}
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
              tasks. You delegate one with a press, and watch it on the right.
            </EmptyState>
          ) : (
            <Tree
              projects={all}
              picked={picked}
              onPick={(id) => setPicked(picked === id ? undefined : id)}
              mainEpic={scene === "before" ? "UPT-300" : undefined}
              marks={{
                "UPT-341": <AutomaticPopover isOpen={scene === "automatic"} />,
              }}
              onDelegate={press}
              below={(task) => (
                <TaskBelow
                  task={task}
                  level={2}
                  projects={all}
                  hasMenuOpen={scene === "menu"}
                  onDelegate={() => press([task.id])}
                />
              )}
            />
          )}
        </div>
        <aside className="sk-now" aria-label="Now">
          <NeedsYou projects={all} />
          <UnderWay projects={all} />
          <Next projects={all} />
        </aside>
      </div>
    </Shell>
  );
}
