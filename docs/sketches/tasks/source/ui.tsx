/** What the three directions share: chips, rings, one-line rows and the settings under the card. */

import {
  Button,
  ButtonGroup,
  DropdownMenu,
  Icon,
  IconButton,
  Popover,
  PriorityIcon,
  StatusIcon,
  Switch,
} from "@agent-tools/design-kit";
import { type CSSProperties, type ReactNode, useState } from "react";
import { needsYou, type Project, type Task, TEXTS } from "./data";
import { BUILDERS } from "./models";
import { Name, TaskText } from "./parts";
import {
  afterBuild,
  blockedBy,
  type Kind,
  kindOf,
  labelsOf,
  next,
  nowOf,
  placed,
  stateOf,
} from "./queue";
import { PLACES } from "./data";
import { SettingsBody } from "./settings";
import { Shell } from "./shell";

const KINDS: Record<Kind | "Project", string> = {
  Project: "folder",
  Idea: "bulb",
  Spike: "search",
  Task: "checklist",
  Epic: "layers",
};

/** New: what a thing is, as a chip tinted whole in its own color. */
export const Chip = ({
  kind,
  isSmall,
}: {
  kind: Kind | "Project";
  /** Only its icon, where there's no room for the word. */
  isSmall?: boolean;
}) => (
  <span
    className={`q-chip ${kind.toLowerCase()}${isSmall ? " small" : ""}`}
    title={kind}
  >
    <Icon name={KINDS[kind]} size={12} />
    <span className="word">{kind}</span>
  </span>
);

/** New: how far a project or an epic is, as a ring. */
export function Ring({ done, total }: { done: number; total: number }) {
  const round = 2 * Math.PI * 6;
  return (
    <svg
      className="q-ring"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      role="img"
      aria-label={`${done} of ${total} done`}
    >
      <circle className="track" cx="8" cy="8" r="6" />
      <circle
        className="arc"
        cx="8"
        cy="8"
        r="6"
        strokeDasharray={`${(round * done) / Math.max(total, 1)} ${round}`}
        transform="rotate(-90 8 8)"
      />
    </svg>
  );
}

/** The kit's own ring for where a task is. */
export function Mark({ task }: { task: Task }) {
  const { standing } = task;
  const status =
    standing.is === "done"
      ? "done"
      : standing.is === "idea"
        ? "backlog"
        : standing.is === "works"
          ? standing.step === 0
            ? "progress"
            : "review"
          : standing.is === "you"
            ? "review"
            : "todo";
  return (
    <span className="q-mark">
      <StatusIcon status={status} size={14} />
    </span>
  );
}

/** New: why a model was picked, as two small chips. */
export function Labels({ id }: { id: string }) {
  const { difficulty, isSensitive } = labelsOf(id);
  return (
    <span className="q-labels">
      <span className="q-label" title="Difficulty">
        {difficulty}
      </span>
      <span
        className={isSensitive ? "q-label sensitive" : "q-label"}
        title="Risk"
      >
        {isSensitive && <Icon name="lock" size={10} />}
        {isSensitive ? "Sensitive" : "Routine"}
      </span>
    </span>
  );
}

export const IdLink = ({ id }: { id: string }) => (
  <a
    className="q-id"
    href={`https://linear.app/uptonm/issue/${id}`}
    target="_blank"
    rel="noreferrer"
  >
    {id}
  </a>
);

/** The press that jumps the line, with another model in its menu for this once. */
export function Now({
  all,
  task,
  isMain,
  isCompact,
  onPress,
}: {
  all: Project[];
  task: Task;
  isMain?: boolean;
  /** Only the icon, where there's no room for the words. */
  isCompact?: boolean;
  onPress?: () => void;
}) {
  const what = nowOf(all, task);
  if (!what) return null;
  if (isCompact) {
    return (
      <IconButton size="sm" icon="play" label={what} onClick={onPress} />
    );
  }
  const variant = isMain ? "primary" : "secondary";
  return (
    <span className="sk-delegate">
      <ButtonGroup label={what}>
        <Button size="sm" variant={variant} onClick={onPress}>
          {what}
        </Button>
        <DropdownMenu
          align="end"
          width={252}
          trigger={
            <IconButton
              size="sm"
              variant={variant}
              icon="chevron-down"
              label="Another model, this one time"
            />
          }
          items={[
            {
              heading:
                task.standing.is === "open"
                  ? "Approves this text. Builds on"
                  : "This one time, builds on",
            },
            {
              label: `The ${labelsOf(task.id).difficulty} pool`,
              description: "Who has usage left",
              checked: true,
            },
            ...BUILDERS[labelsOf(task.id).difficulty].map(
              ({ model, provider, effort }) => ({
                label: model,
                description: `${provider} · ${effort}`,
              }),
            ),
          ]}
        />
      </ButtonGroup>
    </span>
  );
}

/** A task's text, and what the press on it means. */
export function Below({
  all,
  task,
  onNow,
}: {
  all: Project[];
  task: Task;
  onNow: () => void;
}) {
  return (
    <div className="q-below">
      <TaskText text={TEXTS[task.id] ?? "Done when it works on a phone too."} />
      {task.standing.is === "open" && !blockedBy(all, task) && (
        <div className="yes">
          <p className="ls-help">
            <strong>Build now</strong> is your yes to this text, exactly as it is
            now, and puts it first for the next free place.
          </p>
          <Now all={all} task={task} isMain onPress={onNow} />
        </div>
      )}
    </div>
  );
}

export interface Press {
  picked?: string;
  onPick: (id: string) => void;
  onNow: (id: string) => void;
}

/** New: a task in one line. What it is on the left, where it stands on the right. */
export function Line({
  all,
  task,
  level = 0,
  crumb,
  picked,
  onPick,
  onNow,
}: Press & {
  all: Project[];
  task: Task;
  level?: number;
  /** Where it belongs, for a list that isn't a tree. */
  crumb?: string;
}) {
  const { standing } = task;
  const blocked = blockedBy(all, task);
  const isYou = standing.is === "you";
  // In the tree the chip comes first, and the status stands by the number.
  const isTree = level > 0;
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a sketch. */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the same. */}
      <div
        className={`q-line ${standing.is}${picked === task.id ? " picked" : ""}${isTree ? " tree" : ""}`}
        style={{ "--level": level } as CSSProperties}
        onClick={(event) => {
          if (!(event.target as Element).closest("button, a, .ls-pop")) {
            onPick(task.id);
          }
        }}
      >
        {!isTree && <span className="q-caret" />}
        {!isTree && <Mark task={task} />}
        <Chip kind={kindOf(task)} />
        {isTree && <Mark task={task} />}
        <IdLink id={task.id} />
        <span className="q-title">
          <Name text={task.title} />
          {isTree && <Labels id={task.id} />}
          {blocked && <span className="q-sub">{blocked}</span>}
        </span>
        {crumb && <span className="q-crumb">{crumb}</span>}
        {!blocked && (
          <span className={isYou ? "q-state you" : "q-state"}>
            {stateOf(all, task)}
          </span>
        )}
        <span className="q-act">
          {isYou ? (
            <Button size="sm">{standing.press}</Button>
          ) : (
            <>
              <span className="q-wide">
                <Now all={all} task={task} onPress={() => onNow(task.id)} />
              </span>
              <span className="q-narrow">
                <Now
                  all={all}
                  task={task}
                  isCompact
                  onPress={() => onNow(task.id)}
                />
              </span>
            </>
          )}
        </span>
      </div>
      {picked === task.id && (
        <Below all={all} task={task} onNow={() => onNow(task.id)} />
      )}
    </>
  );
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
    </Popover>
  </span>
);

/** What waits for the owner, each with why and its one press. */
export function Needs({ all }: { all: Project[] }) {
  const tasks = needsYou(all);
  return (
    <section className={tasks.length > 0 ? "q-needs" : "q-needs none"}>
      <h2>
        {tasks.length === 0
          ? "Nothing waits for you"
          : `${tasks.length} ${tasks.length === 1 ? "waits" : "wait"} for you`}
      </h2>
      <div className="cards">
        {tasks.map((task) => (
          <article key={task.id}>
            <div className="what">
              <Chip kind={kindOf(task)} isSmall />
              <IdLink id={task.id} />
              <Name text={task.title} />
            </div>
            {task.standing.is === "you" && (
              <div className="why">
                <p>{task.standing.more}</p>
                <Button size="sm" variant="primary">
                  {task.standing.press}
                </Button>
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

/** Each worker place, with its model, its task and how long it's been. */
export function Places({ all }: { all: Project[] }) {
  const busy = placed(all);
  return (
    <section className="q-block">
      <h2>
        Worker places <small>{`${busy.length} of ${PLACES} busy`}</small>
      </h2>
      <div className="q-places">
        {Array.from({ length: PLACES }, (_, index) => {
          const task = busy[index];
          if (task?.standing.is !== "works") {
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: places have no name.
              <article key={index} className="free">
                Free
              </article>
            );
          }
          const isSpike = kindOf(task) === "Spike";
          return (
            <article key={task.id}>
              <div className="what">
                <Mark task={task} />
                <Chip kind={kindOf(task)} isSmall />
                <IdLink id={task.id} />
                <Name text={task.title} />
              </div>
              <div className="who">
                <Labels id={task.id} />
                <span className="model">{task.standing.model}</span>
                <span>
                  {task.standing.since}
                  {isSpike ? ", idle time" : ""}
                </span>
                <Button size="sm" variant="ghost">
                  Stop
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function Checks({ all }: { all: Project[] }) {
  const built = afterBuild(all);
  if (built.length === 0) return null;
  return (
    <section className="q-block">
      <h2>Review and checks</h2>
      {built.map(({ task }) => (
        <div key={task.id} className="q-short whole">
          <Mark task={task} />
          <IdLink id={task.id} />
          <span className="t" title={task.title}>
            <Name text={task.title} />
          </span>
          <span className="end">
            {task.standing.is === "works" && (
              <>
                <span className="step">
                  {task.standing.step === 1 ? "review, " : "checks, "}
                </span>
                {task.standing.since}
              </>
            )}
          </span>
        </div>
      ))}
    </section>
  );
}

export function NextUp({ all }: { all: Project[] }) {
  const waiting = next(all);
  return (
    <section className="q-block">
      <h2>
        Next <small>by priority, spikes last</small>
      </h2>
      {waiting.length === 0 && <p className="ls-help">Nothing waits.</p>}
      {waiting.map((task) => (
        <div key={task.id} className="q-short">
          <PriorityIcon level={task.priority ?? 0} />
          <Chip kind={kindOf(task)} isSmall />
          <IdLink id={task.id} />
          <span className="t" title={task.title}>
            <Name text={task.title} />
          </span>
        </div>
      ))}
    </section>
  );
}

/** The site's frame with the queue's settings lying under its main card. */
export function Page({
  all,
  isOpen,
  children,
}: {
  all: Project[];
  /** Starts with the settings uncovered. */
  isOpen?: boolean;
  children: ReactNode;
}) {
  const [hasSettings, setSettings] = useState(Boolean(isOpen));
  return (
    <Shell
      waiting={needsYou(all).length}
      corner={
        <Button
          size="sm"
          icon="sliders"
          aria-expanded={hasSettings}
          onClick={() => setSettings((open) => !open)}
        >
          Queue settings
        </Button>
      }
      isUncovered={hasSettings}
      under={
        <div className="scroll">
          <SettingsBody />
        </div>
      }
    >
      {children}
    </Shell>
  );
}
