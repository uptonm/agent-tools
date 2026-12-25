import {
  Button,
  CountBadge,
  SearchField,
  SidePanel,
  Tabs,
} from "@agent-tools/design-kit";
import { useState } from "react";
import {
  COUNTS,
  delegate,
  findTask,
  inLine,
  isEpic,
  needsYou,
  projects,
  STEPS,
  TEXTS,
  underWay,
  waiting,
} from "./data";
import { AutomaticPopover } from "./direction-b";
import { Facts } from "./open-task";
import { Name, StepsMark, TaskText } from "./parts";
import { QueueSettings } from "./settings";
import { Shell } from "./shell";
import { Tree } from "./tree";

/**
 * Direction A: one list over the whole width. What happens now is a slim strip
 * on top, and a task's text opens in a panel at the side.
 */
export function DirectionA() {
  const [all, setAll] = useState(() => {
    const start = projects("running");
    for (const item of start[1]?.items ?? []) {
      if (isEpic(item) && item.id === "UPT-300") item.isShut = false;
    }
    return start;
  });
  const [picked, setPicked] = useState<string | undefined>("UPT-344");
  const [hasSettings, setSettings] = useState(false);
  const task = picked ? findTask(all, picked) : undefined;
  const you = needsYou(all);
  return (
    <Shell
      waiting={you.length}
      actions={
        <Button size="sm" icon="sliders" onClick={() => setSettings(true)}>
          Queue settings
        </Button>
      }
    >
      <div className="sk-a">
        <section className="sk-strip" aria-label="Now">
          <div className="sk-needs">
            <header>
              <CountBadge count={you.length} tone="accent" />
              <h2>wait for you</h2>
            </header>
            {you.map(({ id, title, standing }) => (
              <div key={id} className="sk-need">
                <div className="what">
                  <span className="id">{id}</span>
                  <Name text={title} />
                </div>
                {standing.is === "you" && (
                  <Button size="sm" variant="primary">
                    {standing.press}
                  </Button>
                )}
              </div>
            ))}
          </div>
          <div className="sk-cells">
            {underWay(all).map(({ id, title, standing }) =>
              standing.is === "works" ? (
                <div key={id} className="sk-cell">
                  <div className="top">
                    <span className="sk-id">{id}</span>
                    <Name text={title} />
                  </div>
                  <span className="sk-works">
                    <StepsMark at={standing.step} />
                    {STEPS[standing.step]}
                  </span>
                  <span className="sk-quiet">
                    {standing.step < 2
                      ? `${standing.model}, ${standing.since}`
                      : `for ${standing.since}`}
                  </span>
                </div>
              ) : null,
            )}
            <div className="sk-cell">
              <span className="sk-quiet">Next</span>
              <span>{inLine(all)[0]?.id ?? "Nothing"}</span>
              <span className="sk-quiet">
                {inLine(all).length + waiting(all).length} wait
              </span>
            </div>
          </div>
        </section>
        <div className="sk-split">
          <div className="sk-list">
            <div className="sk-bar">
              <Tabs
                label="Which tasks"
                items={[
                  { id: "open", label: "Open", count: COUNTS.open },
                  { id: "ideas", label: "Ideas", count: COUNTS.ideas },
                  { id: "done", label: "Done", count: COUNTS.done },
                  { id: "all", label: "All", count: COUNTS.all },
                ]}
              />
              <span className="ls-grow" />
              <SearchField placeholder="Find a task" kbd="/" />
            </div>
            <Tree
              projects={all}
              isWide={!task}
              picked={picked}
              onPick={(id) => setPicked(picked === id ? undefined : id)}
              marks={{ "UPT-341": <AutomaticPopover /> }}
              onDelegate={(ids) => setAll((before) => delegate(before, ids))}
            />
          </div>
          {task && (
            <div className="sk-side">
              <SidePanel
                contained
                modal={false}
                onClose={() => setPicked(undefined)}
                title={
                  <>
                    <span className="sk-id">{task.id}</span>{" "}
                    <Name text={task.title} />
                  </>
                }
              >
                <TaskText
                  text={TEXTS[task.id] ?? "Done when it works on a phone too."}
                />
                <Facts
                  task={task}
                  projects={all}
                  onDelegate={() =>
                    setAll((before) => delegate(before, [task.id]))
                  }
                />
              </SidePanel>
            </div>
          )}
        </div>
      </div>
      {hasSettings && <QueueSettings onClose={() => setSettings(false)} />}
    </Shell>
  );
}
