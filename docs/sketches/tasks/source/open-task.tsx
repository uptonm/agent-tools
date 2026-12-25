import {
  DescriptionList,
  ExternalLinkButton,
  PriorityIcon,
} from "@agent-tools/design-kit";
import { DEFAULT_MODEL, type Project, type Task, TEXTS, tasksOf } from "./data";
import { Delegate, TaskText } from "./parts";

const PRIORITY = ["No priority", "Urgent", "High", "Medium", "Low"];

/** What a task is next to its text: what it waits for, what it holds up, and the press. */
export function Facts({
  task,
  projects,
  hasMenuOpen,
  onDelegate,
}: {
  task: Task;
  projects: Project[];
  hasMenuOpen?: boolean;
  onDelegate?: () => void;
}) {
  const holdsUp = tasksOf(projects)
    .filter(({ after }) => after?.includes(task.id))
    .map(({ id }) => id);
  const { priority = 0 } = task;
  return (
    <div className="side">
      <DescriptionList
        labelWidth={76}
        items={[
          {
            label: "Waits for",
            value: task.after ? task.after.join(", ") : "Nothing",
          },
          {
            label: "Holds up",
            value: holdsUp.length > 0 ? holdsUp.join(", ") : "Nothing",
          },
          {
            label: "Priority",
            value: (
              <>
                <PriorityIcon level={priority} /> {PRIORITY[priority]}
              </>
            ),
          },
        ]}
      />
      {task.standing.is === "open" && (
        <>
          <p className="ls-help">
            One press starts it on {DEFAULT_MODEL}. It's your yes to this text,
            as it is now.
          </p>
          <div className="acts">
            <Delegate
              isMain
              size="md"
              isOpen={hasMenuOpen}
              onPress={onDelegate}
            />
            <ExternalLinkButton href="#linear" variant="ghost">
              Linear
            </ExternalLinkButton>
          </div>
        </>
      )}
    </div>
  );
}

/** A task's text right below its row, with the press beside it. */
export function TaskBelow({
  task,
  level,
  projects,
  hasMenuOpen,
  onDelegate,
}: {
  task: Task;
  level: number;
  projects: Project[];
  hasMenuOpen?: boolean;
  onDelegate?: () => void;
}) {
  return (
    <div className="sk-open" style={{ marginLeft: level * 24 + 30 }}>
      <TaskText text={TEXTS[task.id] ?? "Done when it works on a phone too."} />
      <Facts
        task={task}
        projects={projects}
        hasMenuOpen={hasMenuOpen}
        onDelegate={onDelegate}
      />
    </div>
  );
}
