"use client";

import {
  Badge,
  BottomSheet,
  Button,
  Combobox,
  DropdownMenu,
  Field,
  IconButton,
  ListRow,
  Select,
  StatusIcon,
  type StatusIconProps,
  TextField,
  TextLink,
} from "@agent-tools/design-kit";
import {
  type ReactNode,
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { Over } from "../../../design/over";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import { useIsPhone } from "../../../design/use-is-phone";
import { likelyRepo } from "./likely-repo";
import styles from "./queue-card.module.css";

// The card "Queue" of the Tasks page: how many workers, on which models in
// which order, and which projects with which repo. Every change saves itself,
// and the page then shows what's saved.

type Press = (form: FormData) => Promise<void>;

/** What the card's presses do. Only the page has them, with the owner's own sign-in. */
export interface QueuePresses {
  readonly setWorkers: Press;
  readonly pickProject: Press;
  readonly unpickProject: Press;
  readonly addModel: Press;
  readonly moveModel: Press;
  readonly setEffort: Press;
  readonly removeModel: Press;
}

/** A model that can be added. */
export interface OfferedModel {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
}

/** A model of the order. */
export interface ModelRow {
  readonly id: string;
  /** For what a screen reader says about its buttons. */
  readonly name: string;
  /** The same for the eye, as the page shows a name that isn't ours. */
  readonly shown: ReactNode;
  /** Whose it is. Nothing while nobody can say. */
  readonly provider?: ReactNode;
  readonly efforts: readonly string[];
  readonly effort: string;
  /** When it has usage again, if it's out of it. */
  readonly backAt?: string;
}

export interface ProjectRow {
  readonly id: string;
  readonly name: string;
  readonly shown: ReactNode;
  readonly repo: ReactNode;
  /** How far it is: as a mark, and in words such as "1 of 2 done". Nothing while Linear can't be read. */
  readonly progress?: { stage: StatusIconProps["status"]; words: string };
}

interface Props {
  readonly workers: number;
  readonly usesFleet?: boolean;
  readonly models: readonly ModelRow[];
  /** Undefined while T3 Code can't be asked. */
  readonly moreModels: readonly OfferedModel[] | undefined;
  readonly projects: readonly ProjectRow[];
  /** Undefined while Linear can't be read. */
  readonly moreProjects: readonly { id: string; name: string }[] | undefined;
  /** The repos that are on, as owner/name. Undefined when nobody knows. */
  readonly repos: readonly string[] | undefined;
  readonly press: QueuePresses;
}

const formOf = (values: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
};

function Part({
  title,
  help,
  side,
  children,
}: {
  title: string;
  help: string;
  /** Its one control, on the line of its title. */
  side?: ReactNode;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <section className={styles.part} aria-labelledby={id}>
      <div className={styles.head}>
        <div className={styles.about}>
          <h3 id={id}>{title}</h3>
          <p className="ls-help">{help}</p>
        </div>
        {side}
      </div>
      {children}
    </section>
  );
}

const WORKERS = ["1", "2", "3", "4", "5", "6", "7", "8"];

function Workers({
  workers,
  press,
  usesFleet,
}: {
  workers: number;
  press: Press;
  usesFleet: boolean;
}) {
  const [shown, show] = useOptimistic(String(workers));
  const [isSaving, save] = useTransition();
  return (
    <Part
      title={usesFleet ? "Primary machine capacity" : "Workers at once"}
      help={
        usesFleet
          ? "Set capacity for other workers on Machines."
          : "How many tasks run at the same time. The others wait in line."
      }
      side={
        <div className={styles.number} aria-busy={isSaving}>
          <Select
            aria-label={
              usesFleet ? "Primary machine capacity" : "Workers at once"
            }
            options={WORKERS}
            value={shown}
            onChange={(value) =>
              save(async () => {
                show(value);
                await press(formOf({ workers: value }));
              })
            }
          />
        </div>
      }
    />
  );
}

/** What T3 Code's own pages call them. */
const effortName = (effort: string) =>
  effort === "xhigh"
    ? "Extra high"
    : effort.charAt(0).toUpperCase() + effort.slice(1);

type Change =
  | { move: string; to: "up" | "down" }
  | { remove: string }
  | { effort: string; of: string };

/** The order as it will be saved, until the page has it. */
function changed(rows: readonly ModelRow[], change: Change): ModelRow[] {
  if ("remove" in change) return rows.filter(({ id }) => id !== change.remove);
  if ("of" in change) {
    return rows.map((row) =>
      row.id === change.of ? { ...row, effort: change.effort } : row,
    );
  }
  const from = rows.findIndex(({ id }) => id === change.move);
  const to = from + (change.to === "up" ? -1 : 1);
  const [one, other] = [rows[from], rows[to]];
  if (!one || !other) return [...rows];
  return rows.map((row, at) => (at === from ? other : at === to ? one : row));
}

const noChange = () => () => {};

/** "3 PM", and "Dec 27, 3 PM" on another day, by this device's clock. */
function clockOf(time: string): string {
  const at = new Date(time);
  const hour = at
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(":00", "");
  if (at.toDateString() === new Date().toDateString()) return hour;
  const day = at.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  return `${day}, ${hour}`;
}

/** Until when, once the page runs on the owner's device: the site doesn't know their clock. */
function OutOfUsage({ backAt }: { backAt: string }) {
  const until = useSyncExternalStore(
    noChange,
    () => clockOf(backAt),
    () => undefined,
  );
  return (
    <Badge tone="warning">
      {until ? `Out of usage until ${until}` : "Out of usage"}
    </Badge>
  );
}

/**
 * What a model does right now, as the queue picks them: the first one with
 * usage left writes, and the next one of those reads. With one left, that one
 * does both.
 */
function markOf(rows: readonly ModelRow[], { id, backAt }: ModelRow) {
  if (backAt) return <OutOfUsage backAt={backAt} />;
  const [writes, reads] = rows.filter((row) => !row.backAt);
  if (writes?.id === id) {
    return <Badge tone="accent">{reads ? "Writes" : "Writes and reads"}</Badge>;
  }
  if (reads?.id === id) return <Badge tone="info">Reads</Badge>;
  return <Badge>Next in line</Badge>;
}

function Effort({
  row: { name, efforts, effort },
  onPick,
}: {
  row: ModelRow;
  onPick: (effort: string) => void;
}) {
  if (efforts.length === 0) return null;
  const options = efforts.map((value) => ({
    value,
    label: effortName(value),
  }));
  // Then it starts with its own default, and the list shows that instead of the first one.
  const isOwn = !efforts.includes(effort);
  if (isOwn) options.unshift({ value: "", label: "Its own default" });
  return (
    // By itself, the list is only as wide as its arrow.
    <div className={styles.effort}>
      <Select
        aria-label={`Effort of ${name}`}
        options={options}
        value={isOwn ? "" : effort}
        onChange={(value) => value && onPick(value)}
      />
    </div>
  );
}

function AddModel({
  models,
  press,
}: {
  models: readonly OfferedModel[];
  press: Press;
}) {
  const isPhone = useIsPhone();
  const [isOpen, setIsOpen] = useState(false);
  const [isAdding, add] = useTransition();
  const items = models.map(({ id, name, provider }) => ({
    label: name,
    description: provider,
    onSelect: () => add(() => press(formOf({ model: id }))),
  }));
  const button = { size: "sm", icon: "plus", "aria-busy": isAdding } as const;
  if (!isPhone) {
    return (
      <DropdownMenu
        align="end"
        items={items}
        trigger={<Button {...button}>Add a model</Button>}
      />
    );
  }
  return (
    <>
      <Button
        {...button}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        Add a model
      </Button>
      <BottomSheet
        open={isOpen}
        onClose={() => setIsOpen(false)}
        title="Add a model"
        description="It goes last in the order."
        items={items}
      />
    </>
  );
}

function Models({
  models,
  more,
  press,
}: {
  models: readonly ModelRow[];
  more: readonly OfferedModel[] | undefined;
  press: QueuePresses;
}) {
  const [rows, change] = useOptimistic(models, changed);
  const [, save] = useTransition();
  const [said, say] = useState("");
  const list = useRef<HTMLOListElement>(null);
  /** The button that keeps the focus once the rows have moved. */
  const pressed = useRef<{ id: string; press: string } | undefined>(undefined);
  const order = rows.map(({ id }) => id).join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: a row that moves loses the focus, so this runs when the order is another one.
  useEffect(() => {
    const { id, press } = pressed.current ?? {};
    pressed.current = undefined;
    if (id === undefined) return;
    const buttons = [
      ...(list.current?.querySelectorAll<HTMLButtonElement>(
        "button[data-press]",
      ) ?? []),
    ].filter((button) => button.dataset.model === id && !button.disabled);
    // At the end of the order, the one that it pressed can't be pressed again.
    const next =
      buttons.find((button) => button.dataset.press === press) ?? buttons[0];
    next?.focus();
  }, [order]);

  function move(form: FormData) {
    const id = String(form.get("model"));
    const to = form.get("to") === "up" ? "up" : "down";
    const next = changed(rows, { move: id, to });
    const place = next.findIndex((row) => row.id === id);
    pressed.current = { id, press: to };
    change({ move: id, to });
    say(`${next[place]?.name} is number ${place + 1} of ${next.length} now.`);
    return press.moveModel(form);
  }
  function remove(form: FormData) {
    const id = String(form.get("model"));
    const at = rows.findIndex((row) => row.id === id);
    const near = rows[at + 1] ?? rows[at - 1];
    if (near) pressed.current = { id: near.id, press: "remove" };
    change({ remove: id });
    say(`${rows[at]?.name} is out of the order.`);
    return press.removeModel(form);
  }
  return (
    <Part
      title="Models"
      help="The first one with usage left writes. The next one reads its pull request."
      side={
        more &&
        more.length > 0 && <AddModel models={more} press={press.addModel} />
      }
    >
      {rows.length > 0 && (
        <ol ref={list} className={styles.rows}>
          {rows.map((row, at) => (
            <li key={row.id}>
              <ListRow
                two
                lead={<span className={styles.place}>{at + 1}</span>}
                title={row.shown}
                subtitle={row.provider}
                trail={markOf(rows, row)}
                actions={
                  <>
                    <span className={styles.below} />
                    <Effort
                      row={row}
                      onPick={(effort) =>
                        save(async () => {
                          change({ effort, of: row.id });
                          await press.setEffort(
                            formOf({ model: row.id, effort }),
                          );
                        })
                      }
                    />
                    <form action={move} className={styles.presses}>
                      <input type="hidden" name="model" value={row.id} />
                      {(["up", "down"] as const).map((to) => (
                        <IconButton
                          key={to}
                          type="submit"
                          name="to"
                          value={to}
                          size="sm"
                          icon={`arrow-${to}`}
                          label={`Move ${row.name} ${to}`}
                          disabled={at === (to === "up" ? 0 : rows.length - 1)}
                          data-press={to}
                          data-model={row.id}
                        />
                      ))}
                    </form>
                    <form action={remove} className={styles.presses}>
                      <input type="hidden" name="model" value={row.id} />
                      <IconButton
                        type="submit"
                        size="sm"
                        icon="x"
                        label={`Remove ${row.name}`}
                        data-press="remove"
                        data-model={row.id}
                      />
                    </form>
                  </>
                }
              />
            </li>
          ))}
        </ol>
      )}
      <p className="ls-sr" role="status">
        {said}
      </p>
      {rows.length === 0 && (
        <p className="ls-help">None yet. Nothing starts without one.</p>
      )}
      {more === undefined && (
        <p className="ls-help">
          T3 Code can't be asked for its models right now.
        </p>
      )}
    </Part>
  );
}

/** Asks first, because the owner's yes to its tasks goes with it. */
function RemoveProject({
  project: { id, name },
  press,
}: {
  project: ProjectRow;
  press: Press;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      <IconButton
        size="sm"
        icon="x"
        label={`Remove ${name}`}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      />
      {isOpen && (
        <form action={press}>
          <input type="hidden" name="project" value={id} />
          <Over
            title={`Remove ${name} from the queue?`}
            description="Your yes to its tasks is taken back. If you add it again, each task needs a new yes. A worker that's on a task goes on, and tasks that wait for a second reader or a merge stop."
            onClose={close}
            buttons={
              <>
                <Button size="lg" onClick={close}>
                  Keep it
                </Button>
                <SubmitButton
                  size="lg"
                  variant="danger-solid"
                  working="Removing…"
                >
                  Remove project
                </SubmitButton>
              </>
            }
          />
        </form>
      )}
    </>
  );
}

/** More than this is a list to search in, as the kit has it. */
const MOST_IN_A_LIST = 10;

/** One of them. `Field` adds what ties it to its label and help. */
function PickOne({
  options,
  onChange,
  ...choice
}: {
  options: readonly { value: string; label: string }[];
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return options.length > MOST_IN_A_LIST ? (
    <Combobox
      {...choice}
      options={[...options]}
      onChange={(value) => onChange(String(value))}
    />
  ) : (
    <Select {...choice} options={[...options]} onChange={onChange} />
  );
}

/** The project and its repo next to each other. The repo that fits its name is picked already. */
function NewProject({
  projects,
  repos,
  press,
  onClose,
}: {
  projects: readonly { id: string; name: string }[];
  repos: readonly string[] | undefined;
  press: Press;
  onClose: () => void;
}) {
  const [project, setProject] = useState(projects[0]?.id ?? "");
  /** The one that they picked themselves, which no other project changes. */
  const [own, setOwn] = useState<string>();
  const choices = useRef<HTMLDivElement>(null);
  // The focus goes to what just came.
  useEffect(() => {
    choices.current?.querySelector<HTMLElement>("button, input")?.focus();
  }, []);
  const name = projects.find(({ id }) => id === project)?.name ?? "";
  const isList = repos !== undefined && repos.length > 0;
  const repo = own ?? (isList ? likelyRepo(name, repos) : undefined) ?? "";
  if (repos?.length === 0) {
    return (
      <div className={styles.new}>
        <p className="ls-help">
          No repo is on, so a project can't get one.{" "}
          <TextLink href="/connectors/github">
            Turn one on on GitHub's page
          </TextLink>
        </p>
        <div className={styles.buttons}>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form action={press} className={styles.new} aria-label="Add a project">
      <input type="hidden" name="project" value={project} />
      <div ref={choices} className={styles.choices}>
        <Field label="Project in Linear">
          <PickOne
            options={projects.map(({ id, name }) => ({
              value: id,
              label: name,
            }))}
            value={project}
            onChange={setProject}
          />
        </Field>
        {isList ? (
          <Field label="Its repo" help="Its workers start there.">
            <PickOne
              options={repos.map((repo) => ({ value: repo, label: repo }))}
              value={repo}
              placeholder="Pick a repo"
              onChange={setOwn}
            />
          </Field>
        ) : (
          <Field
            label="Its repo"
            help="As owner/name. Its workers start there."
          >
            <TextField name="repo" required />
          </Field>
        )}
      </div>
      {isList && <input type="hidden" name="repo" value={repo} />}
      <div className={styles.buttons}>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <SubmitButton
          size="sm"
          working="Adding"
          disabled={!project || (isList && !repo)}
        >
          Add project
        </SubmitButton>
      </div>
    </form>
  );
}

/** What a project's mark says to a screen reader. Its count stands next to it. */
const STAGES: Record<StatusIconProps["status"], string> = {
  ...{ backlog: "No tasks", todo: "Not started", progress: "Under way" },
  ...{ review: "Under way", done: "Done", canceled: "Stopped" },
};

function Projects({
  projects,
  more,
  repos,
  press,
}: {
  projects: readonly ProjectRow[];
  more: readonly { id: string; name: string }[] | undefined;
  repos: readonly string[] | undefined;
  press: QueuePresses;
}) {
  const [isAdding, setIsAdding] = useState(false);
  const opener = useRef<HTMLSpanElement>(null);
  // Closed again once one of them is added.
  const addable = (more ?? []).map(({ id }) => id).join("\n");
  const [addableBefore, setAddableBefore] = useState(addable);
  if (addable !== addableBefore) {
    setAddableBefore(addable);
    setIsAdding(false);
  }
  const close = () => {
    setIsAdding(false);
    opener.current?.querySelector("button")?.focus();
  };
  return (
    <Part
      title="Projects"
      help="The projects in Linear that the queue works on, each in its repo."
      side={
        more &&
        more.length > 0 && (
          <span ref={opener}>
            <Button
              size="sm"
              icon="plus"
              aria-expanded={isAdding}
              onClick={() => setIsAdding(!isAdding)}
            >
              Add a project
            </Button>
          </span>
        )
      }
    >
      {isAdding && more && (
        <NewProject
          projects={more}
          repos={repos}
          press={press.pickProject}
          onClose={close}
        />
      )}
      {projects.length > 0 && (
        <ul className={styles.rows}>
          {projects.map((project) => (
            <li key={project.id}>
              <ListRow
                two
                lead={
                  <StatusIcon
                    status={project.progress?.stage ?? "backlog"}
                    label={STAGES[project.progress?.stage ?? "backlog"]}
                  />
                }
                title={project.shown}
                subtitle={project.repo}
                trail={
                  project.progress && <Badge>{project.progress.words}</Badge>
                }
                actions={
                  <RemoveProject
                    project={project}
                    press={press.unpickProject}
                  />
                }
              />
            </li>
          ))}
        </ul>
      )}
      {projects.length === 0 && (
        <p className="ls-help">None yet. Nothing starts without one.</p>
      )}
      {more === undefined && (
        <p className="ls-help">
          Linear can't be read right now. Connect it on the Connectors page.
        </p>
      )}
    </Part>
  );
}

/** What the owner sets for the queue, in three parts. */
export function QueueCard({
  workers,
  usesFleet = false,
  models,
  moreModels,
  projects,
  moreProjects,
  repos,
  press,
}: Props) {
  return (
    <TitledCard title="Queue" flush>
      <div className={styles.parts}>
        <Workers
          workers={workers}
          press={press.setWorkers}
          usesFleet={usesFleet}
        />
        <Models models={models} more={moreModels} press={press} />
        <Projects
          projects={projects}
          more={moreProjects}
          repos={repos}
          press={press}
        />
      </div>
    </TitledCard>
  );
}
