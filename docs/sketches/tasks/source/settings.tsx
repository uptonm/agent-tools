import {
  Button,
  Icon,
  IconButton,
  ProgressBar,
  Select,
} from "@agent-tools/design-kit";
import { useState } from "react";
import { PLACES } from "./data";
import { bare, Logo } from "./marks";
import {
  BUILDERS,
  type Choice,
  PROVIDERS,
  REVIEWERS,
  USAGE,
} from "./models";

/** What a pool lacks, in everyday words. */
export function lacks(pool: Choice[]): string | undefined {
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
export function Edit({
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
        options={Object.keys(PROVIDERS).map((name) => ({
          value: name,
          label: name,
          lead: <Logo provider={name} />,
        }))}
        value={choice.provider}
        onChange={(provider: string) => fit(provider, choice.model)}
      />
      <Select
        options={Object.keys(models).map((name) => ({
          value: name,
          label: bare(name),
          lead: <Logo provider={choice.provider} />,
        }))}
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

/** A model's name without its provider's, which stands next to it. */
export const short = ({ model }: Choice) => bare(model);

/**
 * New: one ordered pool, one line an entry. A press on a line opens what can be
 * changed in it, moved or taken out.
 */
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
      <div className="head">
        <h4>{name}</h4>
        <IconButton
          size="sm"
          icon="plus"
          label={`Add to ${name}`}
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
        />
      </div>
      {pool.map((choice, index) => (
        <div key={choice.key} className="q-entry">
          <button
            type="button"
            className="line"
            aria-expanded={edited === choice.key}
            onClick={() =>
              setEdited(edited === choice.key ? undefined : choice.key)
            }
          >
            <span className="nth">{index + 1}</span>
            <span className="provider">{choice.provider}</span>
            <span className="model">{short(choice)}</span>
            <span className="effort">{choice.effort}</span>
            <Icon
              name={edited === choice.key ? "chevron-down" : "chevron-right"}
              size={12}
            />
          </button>
          {edited === choice.key && (
            <div className="open">
              <Edit
                choice={choice}
                onChange={(next) =>
                  setPool(
                    pool.map((one) => (one.key === next.key ? next : one)),
                  )
                }
              />
              <div className="moves">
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
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setPool(pool.filter(({ key }) => key !== choice.key))
                  }
                >
                  Take out
                </Button>
              </div>
            </div>
          )}
        </div>
      ))}
      {wrong && (
        <p className="wrong" role="alert">
          {wrong}
        </p>
      )}
    </div>
  );
}

/** New: each provider's windows, one line each, with a mark for even spending. */
const Usage = () => (
  <section className="q-usage">
    <h3>Usage</h3>
    {Object.entries(USAGE).map(([provider, { credits, windows }]) => (
      <div key={provider} className="provider">
        <div className="head">
          <strong>{provider}</strong>
          {credits && <span>{credits}</span>}
        </div>
        {windows.map(({ label, used, passed, resets }) => (
          <div
            key={label}
            className={used > passed ? "window fast" : "window"}
            title={`${used}% used, ${passed}% of the window passed`}
          >
            <span>{label}</span>
            <span className="gauge">
              <ProgressBar value={used} />
              <i style={{ left: `${passed}%` }} />
            </span>
            <span className="ls-num">{used}%</span>
            <span className="resets">{resets}</span>
          </div>
        ))}
      </div>
    ))}
    <p className="ls-help">
      Percent used, and when it resets. The mark is even spending.
    </p>
  </section>
);

/** How many work at once, and the pools that build and review. */
export function SettingsBody() {
  return (
    <div className="sk-settings">
      <section className="q-once">
        <h3>At once</h3>
        <Select
          options={["1", "2", "3", "4", "5", "6", "7", "8"]}
          defaultValue={String(PLACES)}
        />
      </section>
      <Usage />
      <section>
        <h3>Builders</h3>
        <p className="ls-help">
          Difficulty picks the pool. Usage left picks from it, and your order
          breaks a tie.
        </p>
        {Object.entries(BUILDERS).map(([name, pool]) => (
          <Pool key={name} name={name} start={pool} />
        ))}
      </section>
      <section>
        <h3>Reviewers</h3>
        <p className="ls-help">
          Risk picks the pool, another provider than the builder's if it can.
        </p>
        {Object.entries(REVIEWERS).map(([name, pool]) => (
          <Pool key={name} name={name} start={pool} />
        ))}
      </section>
    </div>
  );
}
