/** What the three directions share: chips, rings, one-line rows and the settings under the card. */

import {
  BottomSheet,
  Button,
  ButtonGroup,
  DropdownMenu,
  Icon,
  IconButton,
  Popover,
  PriorityIcon,
  Dialog,
  StatusIcon,
  Switch,
} from "@agent-tools/design-kit";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { needsYou, type Project, type Task, TEXTS } from "./data";
import { bare, Logo, Model } from "./marks";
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
import { useSize } from "./responsive";
import { QueueSettings } from "./headroom";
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
        className={isSensitive ? "q-label sensitive" : "q-label routine"}
        title={isSensitive ? "Sensitive" : "Risk"}
      >
        {isSensitive && <Icon name="lock" size={10} />}
        <span className="word">{isSensitive ? "Sensitive" : "Routine"}</span>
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
  isPlain,
  onPress,
}: {
  all: Project[];
  task: Task;
  isMain?: boolean;
  /** Only the icon, where there's no room for the words. */
  isCompact?: boolean;
  /** Without the menu of models, which the task's text then has. */
  isPlain?: boolean;
  onPress?: () => void;
}) {
  const size = useSize();
  const [isPicking, setPicking] = useState(false);
  const what = nowOf(all, task);
  if (!what) return null;
  if (isCompact) {
    return (
      <IconButton size="sm" icon="play" label={what} onClick={onPress} />
    );
  }
  const variant = isMain ? "primary" : "secondary";
  if (isPlain) {
    return (
      <Button size="sm" variant={isMain ? "primary" : "secondary"} onClick={onPress}>
        {what}
      </Button>
    );
  }
  const heading =
    task.standing.is === "open"
      ? "Approves this text. Builds on"
      : "This one time, builds on";
  const entries = [
    {
      label: `The ${labelsOf(task.id).difficulty} pool`,
      description: "Who has usage left",
      checked: true,
    },
    ...BUILDERS[labelsOf(task.id).difficulty].map(
      ({ model, provider, effort }) => ({
        label: bare(model),
        lead: <Logo provider={provider} />,
        description: `${provider} · ${effort}`,
      }),
    ),
  ];
  const more = (
    <IconButton
      size="sm"
      variant={variant}
      icon="chevron-down"
      label="Another model, this one time"
      onClick={size === "phone" ? () => setPicking(true) : undefined}
    />
  );
  return (
    <span className="sk-delegate">
      <ButtonGroup label={what}>
        <Button size="sm" variant={variant} onClick={onPress}>
          {what}
        </Button>
        {size === "phone" ? (
          more
        ) : (
          <DropdownMenu
            align="end"
            width={252}
            trigger={more}
            items={[{ heading }, ...entries]}
          />
        )}
      </ButtonGroup>
      {size === "phone" && (
        <BottomSheet
          open={isPicking}
          onClose={() => setPicking(false)}
          title={what}
          description={heading}
          items={entries.map((entry) => ({
            ...entry,
            onSelect: () => setPicking(false),
          }))}
        />
      )}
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

/** The state words that are too long for a phone's row. */
const SHORT: Record<string, string> = {
  "Spiked when idle": "When idle",
  "When a place is idle": "When idle",
  "Needs your read": "Needs you",
  "Starts at the next free place": "Next",
  "Asks about a permission": "Asks you",
};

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
  const isPhone = useSize() === "phone" && isTree;
  const open = (event: { target: EventTarget }) => {
    if (!(event.target as Element).closest("button, a, .ls-pop, .ls-overlay")) {
      onPick(task.id);
    }
  };
  if (isPhone) {
    const words = stateOf(all, task);
    const { difficulty, isSensitive } = labelsOf(task.id);
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions: a sketch.
      // biome-ignore lint/a11y/useKeyWithClickEvents: the same.
      <div
        className={`q-row ${standing.is}`}
        style={{ "--level": level } as CSSProperties}
        onClick={open}
      >
        <div className="q-name">
          <Icon name="chevron-right" size={12} />
          <Name text={task.title} />
        </div>
        <div className="q-meta">
          {/* Under an epic a task is what's expected, so only others say. */}
          {(level < 2 || kindOf(task) !== "Task") && (
            <Chip kind={kindOf(task)} isSmall />
          )}
          <Mark task={task} />
          <span className="q-id">{task.id}</span>
          {/* One chip for both labels. Red with a lock is Sensitive. */}
          <span
            className={isSensitive ? "q-label sensitive" : "q-label"}
            title={`${difficulty}, ${isSensitive ? "Sensitive" : "Routine"}`}
          >
            {isSensitive && <Icon name="lock" size={10} />}
            {difficulty}
          </span>
          <span className={isYou ? "q-state you" : "q-state"}>
            {blocked ? `Blocked by ${task.after?.[0]}` : (SHORT[words] ?? words)}
          </span>
          {isYou ? (
            <Button size="sm" onClick={() => onPick(task.id)}>
              {standing.press}
            </Button>
          ) : (
            // In words, because it can say yes to the text.
            <Now all={all} task={task} isPlain onPress={() => onNow(task.id)} />
          )}
        </div>
      </div>
    );
  }
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a sketch. */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the same. */}
      <div
        className={`q-line ${standing.is}${picked === task.id ? " picked" : ""}${isTree ? " tree" : ""}`}
        style={{ "--level": level } as CSSProperties}
        onClick={open}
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
            <Button size="sm" onClick={() => onPick(task.id)}>
              {standing.press}
            </Button>
          ) : (
            <>
              <span className="q-wide">
                <Now all={all} task={task} onPress={() => onNow(task.id)} />
              </span>
              <span className="q-narrow">
                <Now
                  all={all}
                  task={task}
                  isPlain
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

/** What "Automatic" means, where it's switched. A sheet on a phone. */
export function AutomaticPopover({ isOpen }: { isOpen?: boolean }) {
  const size = useSize();
  const [isShown, setShown] = useState(Boolean(isOpen));
  const body = (
    <Switch
      end
      defaultChecked
      label="Pick up new tasks by itself"
      help="Every new task in this epic starts without your press, whoever wrote it. Nothing of it is merged before you've read it."
    />
  );
  if (size === "phone") {
    return (
      <span className="sk-auto">
        <Button size="sm" icon="zap" onClick={() => setShown(true)}>
          Automatic
        </Button>
        <BottomSheet
          open={isShown}
          onClose={() => setShown(false)}
          title="Automatic"
        >
          {body}
        </BottomSheet>
      </span>
    );
  }
  return (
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
        {body}
      </Popover>
    </span>
  );
}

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
          <article key={task.id} data-open={task.id}>
            <div className="what">
              <Chip kind={kindOf(task)} isSmall />
              <IdLink id={task.id} />
              <Name text={task.title} />
            </div>
            {task.standing.is === "you" && (
              <div className="why" title={task.standing.more}>
                <p>{task.standing.words}</p>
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
            <article key={task.id} data-open={task.id}>
              <div className="what">
                <Mark task={task} />
                <Chip kind={kindOf(task)} isSmall />
                <IdLink id={task.id} />
                <Name text={task.title} />
              </div>
              <div className="who">
                <Labels id={task.id} />
                <span className="model">
                  <Model model={task.standing.model} />
                </span>
                <span>
                  {task.standing.since}
                  {isSpike ? ", idle" : ""}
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
        <div key={task.id} data-open={task.id} className="q-short whole">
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
        <div key={task.id} data-open={task.id} className="q-short">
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

/**
 * The site's frame with the queue's settings. Where there's room they lie under
 * its main card. A sketch that adapts puts them in a side panel in a middle
 * window, and in a sheet on a phone.
 */
export function Page({
  all,
  isOpen,
  adapts,
  trail,
  children,
}: {
  all: Project[];
  /** Starts with the settings uncovered. */
  isOpen?: boolean;
  adapts?: boolean;
  /** Where a page below Tasks sits, in place of the title. */
  trail?: ReactNode;
  children: ReactNode;
}) {
  const [hasSettings, setSettings] = useState(Boolean(isOpen));
  const measured = useSize();
  const size = adapts ? measured : "wide";
  // A and C keep the settings under the card. B opens them over it.
  const isUnder = !adapts;
  // On a phone they're a page: in the address, and left with the back button.
  const isPage = size === "phone" && hasSettings;
  const kept = useRef(0);
  const scroller = () =>
    document.querySelector(".ls-shell > .frame > .scroll");
  useEffect(() => {
    if (!adapts) return;
    const follow = () => setSettings(location.pathname === "/b/settings");
    addEventListener("popstate", follow);
    return () => removeEventListener("popstate", follow);
  }, [adapts]);
  useEffect(() => {
    if (size === "phone") scroller()?.scrollTo(0, isPage ? 0 : kept.current);
  }, [isPage, size]);
  const close = () => {
    if (history.state?.settings) return history.back();
    if (location.pathname === "/b/settings") history.replaceState(null, "", "/b");
    setSettings(false);
  };
  const toggle = () => {
    if (hasSettings) return close();
    if (size === "phone") {
      kept.current = scroller()?.scrollTop ?? 0;
      history.pushState({ settings: true }, "", "/b/settings");
    }
    setSettings(true);
  };
  return (
    <>
      <Shell
        size={adapts ? size : undefined}
        trail={trail}
        waiting={needsYou(all).length}
        isOnSettings={isPage}
        corner={
          isPage ? undefined : size === "phone" ? (
            <IconButton
              icon="sliders"
              label="Queue settings"
              aria-expanded={hasSettings}
              onClick={toggle}
            />
          ) : (
            <Button
              size="sm"
              icon="sliders"
              aria-expanded={hasSettings}
              onClick={toggle}
            >
              Queue settings
            </Button>
          )
        }
        isUncovered={isUnder && hasSettings}
        under={
          isUnder ? (
            <div className="scroll">
              <SettingsBody />
            </div>
          ) : undefined
        }
      >
        {isPage && (
          <>
            <div className="q-top q-set-top">
              <IconButton icon="chevron-left" label="Back" onClick={close} />
              <span className="where">Queue settings</span>
            </div>
            <div className="q-set">
              <QueueSettings />
            </div>
          </>
        )}
        {children}
      </Shell>
      {adapts && size !== "phone" && (
        <Dialog
          open={hasSettings}
          onClose={close}
          title="Queue settings"
          size="lg"
          footer={
            <Button size="sm" variant="primary" onClick={close}>
              Done
            </Button>
          }
        >
          <QueueSettings />
        </Dialog>
      )}
    </>
  );
}
