import {
  Avatar,
  Button,
  CountBadge,
  Icon,
  ListRow,
  SectionHeader,
} from "@agent-tools/design-kit";
import {
  afterWords,
  inLine,
  needsYou,
  PLACES,
  type Project,
  placesTaken,
  STEPS,
  type Task,
  underWay,
  waiting,
} from "./data";
import { count, Name, StepsMark } from "./parts";

/** What waits for the owner, which stands out most: each with what it wants and its one press. */
export function NeedsYou({ projects }: { projects: Project[] }) {
  const tasks = needsYou(projects);
  if (tasks.length === 0) {
    return (
      <section className="sk-needs none">
        <header>
          <Icon name="check" size={16} color="var(--success)" />
          <h2>Nothing waits for you</h2>
        </header>
      </section>
    );
  }
  return (
    <section className="sk-needs">
      <header>
        <CountBadge count={tasks.length} tone="accent" />
        <h2>{tasks.length === 1 ? "waits for you" : "wait for you"}</h2>
      </header>
      {tasks.map(({ id, title, standing }) => (
        <div key={id} className="sk-need">
          <div className="what">
            <span className="id">{id}</span>
            <Name text={title} />
          </div>
          {standing.is === "you" && (
            <>
              <p>
                <strong>{standing.words}.</strong> {standing.more}
              </p>
              <Button size="sm" variant="primary">
                {standing.press}
              </Button>
            </>
          )}
        </div>
      ))}
    </section>
  );
}

/** Who works on what: the step, the model and since when, with Stop. */
export function UnderWay({ projects }: { projects: Project[] }) {
  const tasks = underWay(projects);
  const taken = placesTaken(projects);
  return (
    <section className="sk-live">
      <SectionHeader
        title="Under way"
        count={tasks.length}
        actions={
          <span className="sk-quiet">
            {taken} of {count(PLACES, "place")} taken
          </span>
        }
      />
      {tasks.length === 0 && <p className="ls-help">Nobody works right now.</p>}
      {tasks.map((task) => (
        <Run key={task.id} task={task} />
      ))}
    </section>
  );
}

export function Run({ task }: { task: Task }) {
  const { id, title, standing } = task;
  if (standing.is !== "works") return null;
  const { step, model, since } = standing;
  return (
    <ListRow
      lead={
        <Avatar bot name={model} size={24} icon={step === 1 ? "eye" : "bot"} />
      }
      title={
        <>
          <span className="sk-id">{id}</span> <Name text={title} />
        </>
      }
      subtitle={
        <span className="sk-step">
          <StepsMark at={step} />
          <span className="word">{STEPS[step]}</span>
          {step < 2 ? `${model}, ${since}` : `for ${since}`}
        </span>
      }
      actions={
        step < 3 && (
          <Button size="sm" variant="ghost">
            Stop
          </Button>
        )
      }
    />
  );
}

/** What starts next, in its order, and what waits for another task. */
export function Next({ projects }: { projects: Project[] }) {
  const line = inLine(projects);
  const blocked = waiting(projects);
  const free = PLACES - placesTaken(projects);
  return (
    <section className="sk-live">
      <SectionHeader title="Next" count={line.length + blocked.length} />
      {line.length + blocked.length === 0 && (
        <p className="ls-help">
          Nothing is in line.{" "}
          {free > 0 && `${count(free, "place is", "places are")} free.`}
        </p>
      )}
      {line.map(({ id, title, byItself }, index) => (
        <ListRow
          key={id}
          lead={<span className="sk-place">{index + 1}</span>}
          title={
            <>
              <span className="sk-id">{id}</span> <Name text={title} />
            </>
          }
          trail={
            byItself && (
              <span className="sk-self">
                <Icon name="zap" size={12} label="Started by itself" />
              </span>
            )
          }
        />
      ))}
      {blocked.map(({ id, title, after = [] }) => (
        <ListRow
          key={id}
          lead={
            <span className="sk-place">
              <Icon name="clock" size={12} />
            </span>
          }
          title={
            <>
              <span className="sk-id">{id}</span> <Name text={title} />
            </>
          }
          subtitle={`After ${afterWords(after)}`}
        />
      ))}
    </section>
  );
}
