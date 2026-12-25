import {
  BottomSheet,
  Button,
  IconButton,
  ListRow,
  Tabs,
} from "@agent-tools/design-kit";
import { useState } from "react";
import {
  COUNTS,
  DEFAULT_MODEL,
  findTask,
  isEpic,
  needsYou,
  projects,
  STEPS,
  type Task,
  TEXTS,
} from "./data";
import { NeedsYou, Next, UnderWay } from "./live";
import {
  Delegate,
  doneOf,
  Lead,
  MiniProgress,
  Name,
  StepsMark,
  sumOf,
  TaskText,
} from "./parts";
import { PhoneShell } from "./shell";

/** Where it stands, in the line under its title. */
function Line({ task }: { task: Task }) {
  const { standing, id, after } = task;
  return (
    <span className="sk-step">
      {id}
      {standing.is === "works" && (
        <>
          <StepsMark at={standing.step} />
          {STEPS[standing.step]}, {standing.since}
        </>
      )}
      {standing.is === "you" && (
        <span className="sk-you">{standing.words}</span>
      )}
      {standing.is === "line" && " · In line"}
      {(standing.is === "waits" || (standing.is === "open" && after)) &&
        ` · Waits for ${after?.[0]}${after && after.length > 1 ? ` and ${after.length - 1} more` : ""}`}
      {standing.is === "idea" && " · Idea"}
    </span>
  );
}

/**
 * Direction B on a phone: what waits for you first, then the list. "Now" holds
 * the right column of the desktop.
 */
export function Phone({ scene }: { scene?: string }) {
  const [picked, setPicked] = useState<string | undefined>(
    scene === "task" ? "UPT-344" : undefined,
  );
  const [tab, setTab] = useState(scene === "now" ? "now" : "open");
  const all = projects("running");
  const task = picked ? findTask(all, picked) : undefined;
  const row = (each: Task) => (
    <ListRow
      key={each.id}
      lead={<Lead task={each} />}
      title={<Name text={each.title} />}
      subtitle={<Line task={each} />}
      onClick={() => setPicked(each.id)}
      actions={
        each.standing.is === "open" && <Button size="sm">Delegate</Button>
      }
    />
  );
  return (
    <PhoneShell
      waiting={needsYou(all).length}
      actions={<IconButton icon="sliders" label="Queue settings" />}
    >
      <Tabs
        label="What to show"
        value={tab}
        onChange={setTab}
        items={[
          { id: "open", label: "Tasks", count: COUNTS.open },
          { id: "now", label: "Now", count: 4 },
          { id: "ideas", label: "Ideas", count: COUNTS.ideas },
        ]}
      />
      <NeedsYou projects={all} />
      {tab === "now" && (
        <>
          <UnderWay projects={all} />
          <Next projects={all} />
        </>
      )}
      {tab === "open" &&
        all.slice(0, 2).map((project) => (
          <section key={project.name}>
            <div className="sk-project">
              <Name text={project.name.replace("Agent Tools: ", "")} />
              <span className="ls-grow" />
              <MiniProgress done={project.done} total={project.total} />
            </div>
            {project.items.map((item) =>
              isEpic(item) && item.tasks.length > 0 ? (
                <ListRow
                  key={item.id}
                  title={<Name text={item.title} />}
                  subtitle={`${item.id}${item.automatic ? " · Automatic" : ""} · ${sumOf(item.tasks) || `${doneOf(item.tasks)} of ${item.tasks.length} done`}`}
                  onClick={() => {}}
                />
              ) : isEpic(item) ? null : (
                row(item)
              ),
            )}
          </section>
        ))}
      {task && (
        <BottomSheet
          contained={false}
          title={task.title}
          description={task.id}
          onClose={() => setPicked(undefined)}
        >
          <div className="sk-sheet-text">
            <TaskText
              text={TEXTS[task.id] ?? "Done when it works on a phone too."}
            />
            <p className="ls-help">
              One press starts it on {DEFAULT_MODEL}. It's your yes to this
              text, as it is now.
            </p>
            <Delegate isMain size="touch" />
          </div>
        </BottomSheet>
      )}
    </PhoneShell>
  );
}
