import {
  Button,
  Icon,
  IconButton,
  ProgressBar,
  Select,
} from "@agent-tools/design-kit";
import { useState } from "react";
import { PLACES } from "./data";
import { BUILDERS, type Choice, HEADROOM, PROVIDERS, REVIEWERS } from "./models";

/** What a pool lacks, in everyday words. */
function lacks(pool: Choice[]): string | undefined {
  const more = 3 - pool.length;
  const isOne = new Set(pool.map(({ provider }) => provider)).size < 2;
  if (more > 0) {
    return `Add ${more} more${isOne ? ", from a second provider too" : ""}. A pool needs at least 3.`;
  }
  return isOne
    ? "These all come from one provider. Add one from another."
    : undefined;
}

/** A provider, one of its models, and one of that model's efforts. */
function Edit({
  choice,
  onChange,
}: {
  choice: Choice;
  onChange: (next: Choice) => void;
}) {
  const models = PROVIDERS[choice.provider] ?? {};
  // What the new pick doesn't have is taken from what it does have.
  const fit = (provider: string, wanted: string) => {
    const has = PROVIDERS[provider] ?? {};
    const model = has[wanted] ? wanted : (Object.keys(has)[0] ?? "");
    const effort = has[model]?.includes(choice.effort)
      ? choice.effort
      : "medium";
    onChange({ ...choice, provider, model, effort });
  };
  return (
    <div className="selects">
      <Select
        options={Object.keys(PROVIDERS)}
        value={choice.provider}
        onChange={(provider: string) => fit(provider, choice.model)}
      />
      <Select
        options={Object.keys(models)}
        value={choice.model}
        onChange={(model: string) => fit(choice.provider, model)}
      />
      <Select
        options={models[choice.model] ?? []}
        value={choice.effort}
        onChange={(effort: string) => onChange({ ...choice, effort })}
      />
    </div>
  );
}

/** One ordered pool. A press on an entry opens what can be changed in it. */
function Pool({ name, start }: { name: string; start: Choice[] }) {
  const [pool, setPool] = useState(start);
  const [edited, setEdited] = useState<number>();
  const move = (from: number, to: number) =>
    setPool((before) => {
      const after = [...before];
      const [item] = after.splice(from, 1);
      if (item) after.splice(to, 0, item);
      return after;
    });
  const wrong = lacks(pool);
  return (
    <div className={wrong ? "q-pool wrong" : "q-pool"}>
      <h4>{name}</h4>
      {pool.map((choice, index) => (
        <div key={choice.key} className="q-entry">
          <div className="row">
            <button
              type="button"
              aria-expanded={edited === choice.key}
              onClick={() =>
                setEdited(edited === choice.key ? undefined : choice.key)
              }
            >
              <span className="nth">{index + 1}</span>
              <span>
                <span className="model">{choice.model}</span>
                <small>
                  {choice.provider} · {choice.effort}
                </small>
              </span>
            </button>
            <IconButton
              size="sm"
              icon="arrow-up"
              label={`Move ${choice.model} up in ${name}`}
              disabled={index === 0}
              onClick={() => move(index, index - 1)}
            />
            <IconButton
              size="sm"
              icon="arrow-down"
              label={`Move ${choice.model} down in ${name}`}
              disabled={index === pool.length - 1}
              onClick={() => move(index, index + 1)}
            />
            <IconButton
              size="sm"
              icon="x"
              label={`Take ${choice.model} out of ${name}`}
              onClick={() =>
                setPool(pool.filter(({ key }) => key !== choice.key))
              }
            />
          </div>
          {edited === choice.key && (
            <Edit
              choice={choice}
              onChange={(next) =>
                setPool(pool.map((one) => (one.key === next.key ? next : one)))
              }
            />
          )}
        </div>
      ))}
      {wrong && (
        <p className="wrong" role="alert">
          {wrong}
        </p>
      )}
      <Button
        size="sm"
        icon="plus"
        onClick={() => {
          const key = Date.now();
          setPool([
            ...pool,
            {
              key,
              provider: "Claude",
              model: "Claude Sonnet 5.6",
              effort: "medium",
            },
          ]);
          setEdited(key);
        }}
      >
        Add to {name}
      </Button>
    </div>
  );
}

/** How many work at once, and the pools that build and review. */
export function SettingsBody() {
  return (
    <div className="sk-settings">
      <section>
        <h3>At once</h3>
        <p className="ls-help">How many work at the same time.</p>
        <Select
          options={["1", "2", "3", "4", "5", "6", "7", "8"]}
          defaultValue={String(PLACES)}
        />
      </section>
      <section className="q-usage">
        <h3>Usage left</h3>
        {Object.entries(HEADROOM).map(([provider, left]) => (
          <div key={provider}>
            <span>{provider}</span>
            <ProgressBar value={left} />
            <span className="ls-num">{left}%</span>
          </div>
        ))}
      </section>
      <section>
        <h3>Builders</h3>
        <p className="ls-help">
          A task's difficulty picks the pool. From it, the queue takes who has
          usage left, and your order breaks a tie.
        </p>
        {Object.entries(BUILDERS).map(([name, pool]) => (
          <Pool key={name} name={name} start={pool} />
        ))}
      </section>
      <section>
        <h3>Reviewers</h3>
        <p className="ls-help">
          A task's risk picks the pool. The reviewer comes from another provider
          than the builder where it can.
        </p>
        {Object.entries(REVIEWERS).map(([name, pool]) => (
          <Pool key={name} name={name} start={pool} />
        ))}
      </section>
    </div>
  );
}
