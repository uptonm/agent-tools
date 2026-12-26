import {
  Button,
  ButtonGroup,
  CodeBlock,
  DropdownMenu,
  Icon,
  IconButton,
  ListRow,
  ProgressBar,
  StatusIcon,
  Tag,
} from "@agent-tools/design-kit";
import { type ReactNode, useState } from "react";
import {
  afterWords,
  DEFAULT_MODEL,
  type Epic,
  MODELS,
  type Project,
  STEPS,
  type Task,
} from "./data";
import { Logo, Model } from "./marks";

/** What somebody else called a thing, as the site shows it: plain, on one line. */
export const Name = ({ text }: { text: string }) => (
  <span className="own-name" dir="auto">
    {text}
  </span>
);

export const Address = ({ text }: { text: string }) => (
  <span className="own-address" dir="ltr">
    {text}
  </span>
);

/** A task's own text, in the box for what somebody else wrote. */
export const TaskText = ({ text }: { text: string }) => (
  <div className="untrusted sk-text" dir="auto">
    {/* Every other part is between two fences. */}
    {text.split(/^```\w*\n?/m).map((part, index) =>
      index % 2 ? (
        // biome-ignore lint/suspicious/noArrayIndexKey: parts have no name.
        <Code key={index} code={part.replace(/\n$/, "")} />
      ) : (
        part
      ),
    )}
  </div>
);

/** New: the kit's code block, with a switch for wrapping its lines. */
function Code({ code }: { code: string }) {
  const [isWrapped, setWrapped] = useState(true);
  return (
    <div className={isWrapped ? "q-code wrapped" : "q-code"}>
      <CodeBlock plain lineNumbers={false} code={code} />
      <Button
        size="sm"
        variant="ghost"
        aria-pressed={isWrapped}
        onClick={() => setWrapped(!isWrapped)}
      >
        {isWrapped ? "Don't wrap lines" : "Wrap lines"}
      </Button>
    </div>
  );
}

/**
 * New: where a task that's under way is, as four marks. Builds, is reviewed,
 * checks run, is merged. Always next to the word.
 */
export function StepsMark({ at }: { at: number }) {
  return (
    <span
      className="sk-steps"
      role="img"
      aria-label={`Step ${at + 1} of 4: ${STEPS[at]}`}
    >
      {STEPS.map((step, index) => (
        <i
          key={step}
          className={index < at ? "past" : index === at ? "now" : undefined}
        />
      ))}
    </span>
  );
}

/** New: how far a project or an epic is, as the kit's bar in a row. */
export function MiniProgress({ done, total }: { done: number; total: number }) {
  return (
    <span className="sk-mini">
      <span className="bar">
        <ProgressBar value={total === 0 ? 0 : (done / total) * 100} />
      </span>
      <span className="ls-num">
        {done} of {total}
      </span>
    </span>
  );
}

/** Stands on what picks up new tasks by itself. One press opens what that means. */
export const AutomaticMark = () => (
  <span className="sk-auto">
    <Tag small filled icon="zap">
      Automatic
    </Tag>
  </span>
);

export const IdeaMark = () => (
  <Tag small color="var(--violet)">
    Idea
  </Tag>
);

/** A press that starts it on the default model, and a small menu for another one this time. */
export function Delegate({
  what = "Delegate",
  isMain,
  isOpen,
  size = "sm",
  onPress,
}: {
  what?: string;
  isMain?: boolean;
  /** For a picture: with its menu open. */
  isOpen?: boolean;
  size?: "sm" | "md" | "touch";
  onPress?: () => void;
}) {
  const variant = isMain ? "primary" : "secondary";
  return (
    <span className="sk-delegate">
      <ButtonGroup label={what}>
        <Button size={size} variant={variant} onClick={onPress}>
          {what}
        </Button>
        <DropdownMenu
          align="end"
          width={252}
          defaultOpen={isOpen}
          trigger={
            <IconButton
              size={size}
              variant={variant}
              icon="chevron-down"
              label="Another model, this one time"
            />
          }
          items={[
            { heading: "This one time, on" },
            ...MODELS.map(({ name, by }) => ({
              lead: <Logo provider={by} />,
              label: name,
              description: name === DEFAULT_MODEL ? `${by}. Your default` : by,
              checked: name === DEFAULT_MODEL,
            })),
          ]}
        />
      </ButtonGroup>
    </span>
  );
}

/** The mark at the start of a row: how far the task is, in the kit's own ring. */
export function Lead({ task }: { task: Task }) {
  const { standing } = task;
  switch (standing.is) {
    case "idea":
      return <Icon name="bulb" size={14} color="var(--violet)" label="Idea" />;
    case "done":
      return <StatusIcon status="done" label="Done" />;
    case "open":
      return <StatusIcon status="todo" label="Not delegated" />;
    case "line":
    case "waits":
      return (
        <Icon name="clock" size={14} color="var(--text-muted)" label="Waits" />
      );
    case "works":
      return (
        <StatusIcon
          status={standing.step === 0 ? "progress" : "review"}
          label={STEPS[standing.step]}
        />
      );
    case "you":
      return (
        <Icon name="user" size={14} color="var(--accent)" label="Needs you" />
      );
  }
}

const PLACE = ["", "next", "2nd", "3rd", "4th", "5th"];

/** "Waits for UPT-305 and 6 more", quiet, with a clock. */
export const WaitsFor = ({ after }: { after: readonly string[] }) => (
  <span className="sk-waits">
    <Icon name="clock" size={12} />
    After {afterWords(after)}
  </span>
);

/** What a row says at its end: where the task stands, or the press to delegate it. */
export function Stands({
  task,
  isWide,
  hasMenuOpen,
  onDelegate,
}: {
  task: Task;
  /** With the model and since when, where no column next to the list says it. */
  isWide?: boolean;
  hasMenuOpen?: boolean;
  onDelegate?: () => void;
}) {
  const { standing, after } = task;
  switch (standing.is) {
    case "idea":
      return <IdeaMark />;
    case "done":
      return null;
    case "open":
      return (
        <>
          {after && <WaitsFor after={after} />}
          <Delegate isOpen={hasMenuOpen} onPress={onDelegate} />
        </>
      );
    case "line":
      return <span className="sk-quiet">In line, {PLACE[standing.place]}</span>;
    case "waits":
      return <WaitsFor after={after ?? []} />;
    case "works":
      return (
        <span className="sk-works">
          <StepsMark at={standing.step} />
          {STEPS[standing.step]}
          {isWide && (
            <span className="sk-quiet">
              {standing.step === 1 ? "by " : "on "}
              <Model model={standing.model} />, {standing.since}
            </span>
          )}
        </span>
      );
    case "you":
      return (
        <>
          <span className="sk-you">{standing.words}</span>
          <Button size="sm">{standing.press}</Button>
        </>
      );
  }
}

/** New: one row of the tree. The kit's row, moved in by its level. */
export function TaskRow({
  task,
  level,
  isWide,
  isPicked,
  hasMenuOpen,
  onPick,
  onDelegate,
  lead,
}: {
  task: Task;
  level: number;
  isWide?: boolean;
  isPicked?: boolean;
  hasMenuOpen?: boolean;
  onPick?: () => void;
  onDelegate?: () => void;
  lead?: ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a sketch. The real row is a link with its buttons beside it.
    // biome-ignore lint/a11y/useKeyWithClickEvents: the same.
    <div
      className={`sk-row ${task.standing.is}`}
      style={{ paddingLeft: level * 20 }}
      onClick={(event) => {
        // A press on a button in the row is that button's.
        if (!(event.target as Element).closest("button, .ls-pop")) onPick?.();
      }}
    >
      <ListRow
        selected={isPicked}
        lead={lead ?? <Lead task={task} />}
        id={task.id}
        title={
          <>
            <Name text={task.title} />
            {task.byItself && (
              <span className="sk-self" title="Started by itself">
                <Icon name="zap" size={12} label="Started by itself" />
              </span>
            )}
          </>
        }
        trail={
          <Stands
            task={task}
            isWide={isWide}
            hasMenuOpen={hasMenuOpen}
            onDelegate={onDelegate}
          />
        }
      />
    </div>
  );
}

export const Caret = ({ isOpen }: { isOpen: boolean }) => (
  <span className="sk-caret">
    <Icon name={isOpen ? "chevron-down" : "chevron-right"} size={14} />
  </span>
);

const count = (number: number, one: string, many = `${one}s`) =>
  `${number} ${number === 1 ? one : many}`;

/** "3 under way, 1 needs you, 5 wait", for an epic or a project that has anything going on. */
export function sumOf(tasks: readonly Task[]): string {
  const of = (...kinds: string[]) =>
    tasks.filter(({ standing }) => kinds.includes(standing.is)).length;
  const parts = [
    of("works") > 0 && `${of("works")} under way`,
    of("you") > 0 && count(of("you"), "needs you", "need you"),
    of("line", "waits") > 0 && count(of("line", "waits"), "waits", "wait"),
  ];
  return parts.filter(Boolean).join(", ");
}

export const doneOf = (tasks: readonly Task[]) =>
  tasks.filter(({ standing }) => standing.is === "done").length;

export const openOf = (tasks: readonly Task[]) =>
  tasks.filter(({ standing }) => standing.is === "open");

/** New: the row of an epic. It shows how far it is, and takes the press for all of its tasks. */
export function EpicRow({
  epic,
  level,
  isOpen,
  isMain,
  hasSum = true,
  onToggle,
  onDelegate,
  onAutomatic,
  mark,
}: {
  epic: Epic;
  level: number;
  isOpen: boolean;
  /** Its press is the one main action in sight. */
  isMain?: boolean;
  hasSum?: boolean;
  onToggle?: () => void;
  onDelegate?: () => void;
  onAutomatic?: () => void;
  /** Replaces the Automatic mark, such as with its popover. */
  mark?: ReactNode;
}) {
  const { tasks } = epic;
  const open = openOf(tasks).length;
  const isIdea = epic.standing.is === "idea";
  const sum = sumOf(tasks);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a sketch.
    // biome-ignore lint/a11y/useKeyWithClickEvents: the same.
    <div
      className="sk-row sk-epic"
      style={{ paddingLeft: level * 20 }}
      onClick={(event) => {
        if (!(event.target as Element).closest("button, .ls-pop")) onToggle?.();
      }}
    >
      <ListRow
        lead={
          <>
            <Caret isOpen={isOpen} />
            {isIdea ? (
              <Icon name="bulb" size={14} color="var(--violet)" label="Idea" />
            ) : (
              <Icon name="layers" size={14} label="Epic" />
            )}
          </>
        }
        id={epic.id}
        title={
          <>
            <Name text={epic.title} />
            {epic.automatic &&
              (mark ?? (
                // biome-ignore lint/a11y/noStaticElementInteractions: a sketch.
                // biome-ignore lint/a11y/useKeyWithClickEvents: the same.
                <span onClick={onAutomatic}>
                  <AutomaticMark />
                </span>
              ))}
          </>
        }
        trail={
          isIdea ? (
            <IdeaMark />
          ) : (
            <>
              {hasSum && sum && <span className="sk-quiet">{sum}</span>}
              {tasks.length > 0 && (
                <MiniProgress done={doneOf(tasks)} total={tasks.length} />
              )}
              {open > 0 && (
                <Delegate
                  what={
                    isMain ? `Delegate ${count(open, "task")}` : "Delegate epic"
                  }
                  isMain={isMain}
                  onPress={onDelegate}
                />
              )}
            </>
          )
        }
      />
    </div>
  );
}

/** New: the row of a project, which heads its epics and tasks. */
export function ProjectRow({
  project,
  isOpen,
  onToggle,
  children,
}: {
  project: Project;
  isOpen: boolean;
  onToggle?: () => void;
  /** At its end, before the menu. */
  children?: ReactNode;
}) {
  const { name, repo, total, done, ideas = 0, automatic } = project;
  const left = total - done - ideas;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a sketch.
    // biome-ignore lint/a11y/useKeyWithClickEvents: the same.
    <div
      className="sk-project"
      onClick={(event) => {
        if (!(event.target as Element).closest("button, .ls-pop")) onToggle?.();
      }}
    >
      <Caret isOpen={isOpen} />
      <Icon name="folder" size={14} />
      <Name text={name} />
      {repo ? (
        <Address text={repo} />
      ) : (
        <Button size="sm" icon="branch">
          Pick its repo
        </Button>
      )}
      {automatic && <AutomaticMark />}
      <span className="ls-grow" />
      {children}
      <span className="sk-quiet">
        {left === 0
          ? "All done"
          : `${left} open${ideas > 0 ? `, ${count(ideas, "idea")}` : ""}`}
      </span>
      <MiniProgress done={done} total={total} />
      <IconButton size="sm" icon="more" label={`More for ${name}`} />
    </div>
  );
}

/** "4 done", folded at the end of an epic. */
export const Folded = ({
  level,
  children,
}: {
  level: number;
  children: ReactNode;
}) => (
  <div className="sk-folded" style={{ paddingLeft: level * 20 + 8 }}>
    <Caret isOpen={false} />
    {children}
  </div>
);

/** A few words over a group of rows, inside an epic. */
export const Caption = ({
  level,
  children,
}: {
  level: number;
  children: ReactNode;
}) => (
  <div className="sk-caption" style={{ paddingLeft: level * 20 + 8 }}>
    {children}
  </div>
);

export { count };
